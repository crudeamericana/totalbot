"""Private native PostgreSQL+pgvector and Redis-protocol Valkey, no system services."""
import contextlib
import errno
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from tools import local_stack

DATA="native-store"
PG_VERSION="17"
VECTOR_VERSION="0.8.7"
INITIALIZED=".initialized"

def data_root(workspace):
    return workspace.parent/DATA

def exists(workspace):
    path=data_root(workspace)
    return path.exists() or path.is_symlink()

def private_dir(path):
    if path.is_symlink() or (path.exists() and not path.is_dir()):
        raise ValueError("Unsafe native store path; no data changed.")
    path.mkdir(mode=0o700,exist_ok=True)
    if path.stat().st_mode&0o077:
        raise ValueError("Native store directory must be private.")
    return path

def model_root(workspace):
    # New native models live beside, not inside, the versioned source.
    # An earlier development install keeps its existing cache location.
    legacy=workspace/".zipbot-models"
    stable=workspace.parent/"model-runtime"
    if legacy.exists() or legacy.is_symlink():
        if stable.exists() or stable.is_symlink():
            raise ValueError("Two local model caches exist; review the previous installation before changing either.")
        private_dir(legacy)
        return workspace
    return private_dir(stable)

def packaged_runtime():
    # Set only by the verified bundle launcher. No model-controlled paths.
    value=os.environ.get("ZIPBOT_NATIVE_RUNTIME")
    if not value:
        raise ValueError("This package does not include native stores. Install the matching ZipBot build.")
    path=Path(value)
    for relative in ("postgres/bin/postgres","postgres/bin/initdb","postgres/bin/psql","postgres/bin/createdb","valkey/valkey-server"):
        binary=path/relative
        if binary.is_symlink() or not binary.is_file() or not os.access(binary,os.X_OK):
            raise ValueError("Incomplete native runtime. Reinstall the matching ZipBot build.")
    return path

def verify_initialized(root):
    marker=root/INITIALIZED
    if not (marker.exists() or marker.is_symlink()):return
    if local_stack.private_read(marker)!="zipbot-native-store-v1\n":
        raise ValueError("Native store marker is invalid; do not recreate storage.")
    for path in (root/"pgdata",root/"valkey-data",root/"valkey-data/appendonlydir"):
        if path.is_symlink() or not path.is_dir():
            raise ValueError("Previously initialized native storage is missing. Restore its backup; no new history was created.")
    for path in (root/"pgdata/PG_VERSION",root/"valkey-data/appendonlydir/appendonly.aof.manifest"):
        if path.is_symlink() or not path.is_file():
            raise ValueError("Previously initialized native store files are missing. Restore its backup; no new data was created.")

def mark_initialized(root):
    marker=root/INITIALIZED
    if marker.exists():return
    fd=os.open(marker,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w") as f:
        f.write("zipbot-native-store-v1\n")
        f.flush()
        os.fsync(f.fileno())

def prepare(workspace):
    root=data_root(workspace)
    if not exists(workspace) and (workspace/".env").exists():
        raise ValueError("Existing settings have no matching native store. No new database created.")
    if exists(workspace) and not (root/local_stack.FILE).is_file():
        if root.is_symlink() or not root.is_dir() or any(root.iterdir()) or (workspace/".env").exists():
            raise ValueError("Existing native store identity is missing; preserve the directory and recover its settings.")
    private_dir(root)
    verify_initialized(root)
    values=local_stack.config(root)
    return root,values

def existing_values(workspace):
    root=data_root(workspace)
    if not exists(workspace) or not (root/local_stack.FILE).is_file():
        raise ValueError("Native store identity is missing.")
    private_dir(root)
    verify_initialized(root)
    return local_stack.config(root)

def clean_env():
    allowed={"HOME","PATH","TMPDIR","TMP","TEMP","LANG","LC_ALL","LC_CTYPE"}
    return {k:v for k,v in os.environ.items() if k in allowed}

def command(args, env=None, timeout=60, capture=False):
    result=subprocess.run(args,env=env or clean_env(),check=True,timeout=timeout,
                          stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL,text=True)
    return result.stdout.strip() if capture else None

def init_postgres(root,runtime,values):
    data=root/"pgdata"
    if data.is_symlink() or (data.exists() and not data.is_dir()):
        raise ValueError("Unsafe PostgreSQL data directory.")
    if data.exists():
        version=local_stack.private_read(data/"PG_VERSION").strip()
        if version!=PG_VERSION:
            raise ValueError("Native PostgreSQL major version changed. Verified database backup/upgrade required.")
        return data
    with tempfile.TemporaryDirectory(prefix=".pg-init-",dir=root) as temp:
        stage=Path(temp)/"data"
        pw=Path(temp)/"password"
        fd=os.open(pw,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:f.write(values["ZIPBOT_DB_PASSWORD"]+"\n")
        command([str(runtime/"postgres/bin/initdb"),"-D",str(stage),"-U","zipbot","--pwfile="+str(pw),
                 "--auth=scram-sha-256","--no-locale","--encoding=UTF8"],timeout=120)
        os.rename(stage,data)
    return data

def verify_free(port):
    with socket.socket() as sock:
        sock.settimeout(.5)
        if sock.connect_ex(("127.0.0.1",int(port)))!=errno.ECONNREFUSED:
            raise ValueError("A private database port is occupied. Stop the previous session; no unrelated process was touched.")

def pg_query(runtime,values,database,sql):
    env=clean_env()
    env.update({"PGPASSWORD":values["ZIPBOT_DB_PASSWORD"],"PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"2"})
    return command([str(runtime/"postgres/bin/psql"),"-X","-w","-h","127.0.0.1","-p",values["ZIPBOT_DB_PORT"],
                    "-U","zipbot","-d",database,"-At","-v","ON_ERROR_STOP=1","-c",sql],env=env,timeout=10,capture=True)

def valkey_config(root,values):
    data=private_dir(root/"valkey-data")
    config=root/"valkey.conf"
    if config.is_symlink() or (config.exists() and (not config.is_file() or config.stat().st_mode&0o077)):
        raise ValueError("Unsafe local queue configuration.")
    quoted=str(data).replace("\\","\\\\").replace('"','\\"')
    if "\n" in quoted or "\r" in quoted: raise ValueError("Unsupported local storage path.")
    text=f'''bind 127.0.0.1
port {values["ZIPBOT_REDIS_PORT"]}
protected-mode yes
requirepass {values["ZIPBOT_REDIS_PASSWORD"]}
dir "{quoted}"
appendonly yes
appendfsync everysec
save 60 1
daemonize no
logfile ""
'''
    if config.exists():
        if local_stack.private_read(config)!=text:
            raise ValueError("Local queue configuration changed; no data changed.")
    else:
        fd=os.open(config,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:f.write(text)
    return config

def queue_ping(values):
    def resp(*args):
        return b"*"+str(len(args)).encode()+b"\r\n"+b"".join(b"$"+str(len(x)).encode()+b"\r\n"+x+b"\r\n" for x in args)
    with socket.create_connection(("127.0.0.1",int(values["ZIPBOT_REDIS_PORT"])),timeout=2) as sock:
        sock.settimeout(2)
        stream=sock.makefile("rb")
        sock.sendall(resp(b"PING"))
        if not stream.readline(256).startswith(b"-NOAUTH"):
            raise ValueError("Private queue did not require authentication.")
        sock.sendall(resp(b"AUTH",values["ZIPBOT_REDIS_PASSWORD"].encode()))
        if stream.readline(256)!=b"+OK\r\n": raise ValueError("Private queue rejected its configured identity.")
        sock.sendall(resp(b"PING"))
        return stream.readline(256)==b"+PONG\r\n"

def process(args):
    return subprocess.Popen(args,env=clean_env(),start_new_session=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

def stop(proc, sig):
    if proc is None or proc.poll() is not None:return
    with contextlib.suppress(ProcessLookupError):proc.send_signal(sig)
    try:proc.wait(timeout=30)
    except subprocess.TimeoutExpired as exc:
        # Do not hard-kill a database with pending writes.
        raise ValueError("A private database did not stop cleanly. Data retained; close the prior setup before retrying.") from exc

@contextlib.contextmanager
def running(root,runtime,values):
    verify_initialized(root)
    verify_free(values["ZIPBOT_DB_PORT"])
    verify_free(values["ZIPBOT_REDIS_PORT"])
    pgdata=init_postgres(root,runtime,values)
    config=valkey_config(root,values)
    pg=queue=None
    try:
        pg=process([str(runtime/"postgres/bin/postgres"),"-D",str(pgdata),"-h","127.0.0.1","-p",values["ZIPBOT_DB_PORT"],"-c","unix_socket_directories="])
        deadline=time.monotonic()+30
        while time.monotonic()<deadline:
            if pg.poll() is not None:raise ValueError("Private PostgreSQL stopped before readiness.")
            try:
                if pg_query(runtime,values,"postgres","SELECT 1")=="1":break
            except (subprocess.SubprocessError,OSError):pass
            time.sleep(.5)
        else:raise ValueError("Private PostgreSQL did not become ready.")
        if pg_query(runtime,values,"postgres","SELECT 1 FROM pg_database WHERE datname='zipbot'")!="1":
            pg_query(runtime,values,"postgres","CREATE DATABASE zipbot")
        pg_query(runtime,values,"zipbot","CREATE EXTENSION IF NOT EXISTS vector")
        if pg_query(runtime,values,"zipbot","SELECT extversion FROM pg_extension WHERE extname='vector'")!=VECTOR_VERSION:
            raise ValueError("Private pgvector version differs; migration refused.")
        queue=process([str(runtime/"valkey/valkey-server"),str(config)])
        deadline=time.monotonic()+30
        while time.monotonic()<deadline:
            if queue.poll() is not None:raise ValueError("Private Valkey stopped before readiness.")
            try:
                if queue_ping(values):break
            except OSError:pass
            time.sleep(.5)
        else:raise ValueError("Private Valkey did not become ready.")
        mark_initialized(root)
        verify_initialized(root)
        yield local_stack.urls(values)
    finally:
        try:stop(queue,signal.SIGTERM)
        finally:stop(pg,signal.SIGINT)

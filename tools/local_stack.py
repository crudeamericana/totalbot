"""Private, resumable loopback-only development stores. Never delete volumes."""
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess

FILE = ".env.zipbot-local"
KEYS = ("ZIPBOT_PROJECT", "ZIPBOT_DB_PASSWORD", "ZIPBOT_REDIS_PASSWORD", "ZIPBOT_DB_PORT", "ZIPBOT_REDIS_PORT")

def private_read(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("Unsafe local stack settings")
    if os.name == "posix" and path.stat().st_mode & 0o077:
        raise ValueError("Private local stack settings must be restricted to your user (chmod 600)")
    return path.read_text()

def free_ports():
    # Reserve both while selecting. Docker still checks actual availability when publishing.
    with socket.socket() as a, socket.socket() as b:
        for sock in (a,b):
            sock.bind(("127.0.0.1",0))
        return str(a.getsockname()[1]),str(b.getsockname()[1])

def config(root:Path):
    path=root/FILE
    if not path.exists() and not path.is_symlink():
        db_port,redis_port=free_ports()
        values={"ZIPBOT_PROJECT":"zipbot-"+secrets.token_hex(8),"ZIPBOT_DB_PASSWORD":secrets.token_hex(24),"ZIPBOT_REDIS_PASSWORD":secrets.token_hex(24),"ZIPBOT_DB_PORT":db_port,"ZIPBOT_REDIS_PORT":redis_port}
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:
            for k,v in values.items(): f.write(f"{k}={v}\n")
    values={}
    for line in private_read(path).splitlines():
        if "=" not in line: raise ValueError("Invalid local stack settings")
        k,v=line.split("=",1)
        if k not in KEYS or k in values: raise ValueError("Invalid local stack settings")
        values[k]=v
    if set(values)!=set(KEYS): raise ValueError("Missing local stack settings")
    if not re.fullmatch(r"zipbot-[a-f0-9]{16}",values["ZIPBOT_PROJECT"]):raise ValueError("Invalid stack name")
    for k in ("ZIPBOT_DB_PASSWORD","ZIPBOT_REDIS_PASSWORD"):
        if not re.fullmatch(r"[a-f0-9]{48}",values[k]):raise ValueError("Unsafe stack secret")
    for k in ("ZIPBOT_DB_PORT","ZIPBOT_REDIS_PORT"):
        if not values[k].isdigit() or not 1024<=int(values[k])<=65535:raise ValueError("Invalid loopback port")
    if values["ZIPBOT_DB_PORT"]==values["ZIPBOT_REDIS_PORT"]:raise ValueError("Conflicting loopback ports")
    return values

def urls(values):
    return (f"postgresql://zipbot:{values['ZIPBOT_DB_PASSWORD']}@127.0.0.1:{values['ZIPBOT_DB_PORT']}/zipbot",
            f"redis://:{values['ZIPBOT_REDIS_PASSWORD']}@127.0.0.1:{values['ZIPBOT_REDIS_PORT']}")

def verify_app_env(root,values):
    path=root/".env"
    data=private_read(path)
    db,redis=urls(values)
    for name,value in (("DATABASE_URL",db),("REDIS_URL",redis)):
        matching=[line for line in data.splitlines() if line.startswith(name+"=")]
        if matching!=[f'{name}="{value}"']:
            raise ValueError("Existing application .env does not match this local stack. No database changed.")

def child_env():
    # Compose interpolation prefers the environment over the private file.
    return {k:v for k,v in os.environ.items() if not k.startswith(("ZIPBOT_","COMPOSE_"))}

def check_docker(run,root):
    env=child_env()
    host=env.get("DOCKER_HOST")
    if host and not host.startswith(("unix://","npipe://")):
        raise ValueError("Choose a local Docker context; remote daemons are not supported")
    context=run(["docker","context","show"],cwd=root,capture=True,env=env)
    endpoint=run(["docker","context","inspect",context,"--format","{{.Endpoints.docker.Host}}"],cwd=root,capture=True,env=env)
    if not endpoint.startswith(("unix://","npipe://")):
        raise ValueError("Choose a local Docker context; remote daemons are not supported")
    run(["docker","compose","version"],cwd=root,env=env)

def command(root,values,action):
    if action not in ("up","stop"):raise ValueError("Invalid stack action")
    base=["docker","compose","--env-file",str(root/FILE),"--project-name",values["ZIPBOT_PROJECT"],"-f",str(root/"compose.local.yml")]
    return base+(["up","-d","--wait","--wait-timeout","120"] if action=="up" else ["stop"])

def start(root,values,run):
    verify_app_env(root,values)
    run(command(root,values,"up"),cwd=root,env=child_env())

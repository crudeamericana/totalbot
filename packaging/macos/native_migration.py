"""Reviewed native schema transition only; restore/migrate a clone, never the user's original."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile

import native_stores as native

OLD_SCHEMA="97a5fc410984f3ba2b8126f25cddb220f2781701f2153b7c43c630462a96ab40"
NEW_SCHEMA="f37bcd8a334bc0803ad0f179dce0b2ab103957804c430f883a513265d0005cde"
ADDITION="prisma/migrations/0013_zipbot_local_routines/migration.sql"
ADDITION_SHA="4ee3917da92cac462628112a458c6fcdeead33888a18ad5cd4c153ead2200b33"
SCHEMA="prisma/schema.prisma"
JOURNAL=".native-migration-in-progress"
NAME=re.compile(r"^[a-f0-9]{40}$")
TABLE=re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def transition(old,new):
    return (
        digest(old.get(SCHEMA,b""))==OLD_SCHEMA
        and digest(new.get(SCHEMA,b""))==NEW_SCHEMA
        and ADDITION not in old
        and digest(new.get(ADDITION,b""))==ADDITION_SHA
        and set(new)==set(old)|{ADDITION}
        and all(old[p]==new[p] for p in old if p!=SCHEMA)
    )

def manifest(root):
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077:
        raise ValueError("Private migration store is not a safe directory.")
    result={}
    for path in sorted(root.rglob("*")):
        mode=path.lstat().st_mode
        rel=str(path.relative_to(root))
        if stat.S_ISDIR(mode):
            result[rel]=("directory",stat.S_IMODE(mode))
        elif stat.S_ISREG(mode):
            with path.open("rb") as f:
                result[rel]=(hashlib.file_digest(f,"sha256").hexdigest(),stat.S_IMODE(mode),path.stat().st_size)
        else:
            raise ValueError("Native store contains an unsupported link or special file. Migration refused.")
    return result

def clean_stores(root, runtime, values):
    native.verify_initialized(root)
    if not (root/native.INITIALIZED).is_file() or (root/"pgdata/postmaster.pid").exists():
        raise ValueError("Stop and verify the initialized native stores before migrating.")
    for key in ("ZIPBOT_DB_PORT","ZIPBOT_REDIS_PORT"):
        native.verify_free(values[key])
    ctl=runtime/"postgres/bin/pg_controldata"
    if not ctl.is_file():
        raise ValueError("The native package cannot verify the database shutdown.")
    env={**native.clean_env(),"LC_ALL":"C"}
    output=native.command([str(ctl),str(root/"pgdata")],env=env,timeout=30,capture=True)
    if not re.search(r"^Database cluster state:\s+shut down\s*$",output,re.M):
        raise ValueError("PostgreSQL was not shut down cleanly. Reopen and stop ZipBot before migrating.")

def query(runtime,values,sql):
    env={**native.clean_env(),"PGPASSWORD":values["ZIPBOT_DB_PASSWORD"],"PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"2"}
    return native.command([str(runtime/"postgres/bin/psql"),"-X","-w","-h","127.0.0.1","-p",values["ZIPBOT_DB_PORT"],"-U","zipbot","-d","zipbot","-At","-v","ON_ERROR_STOP=1","-c",sql],env=env,timeout=120,capture=True)

def table_names(runtime,values):
    names=query(runtime,values,"SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    if not names or any(not TABLE.fullmatch(name) for name in names):
        raise ValueError("Unexpected database tables; migration refused.")
    return set(names)

def fingerprint(runtime,values,names):
    # Compare every original user/application table, independently of physical
    # page layout. Only database-local aggregate hashes are returned; no rows
    # or private values are emitted to logs.
    return {name:query(runtime,values,f'''SELECT count(*)::text || ':' ||
      coalesce(sum(hashtextextended(row_to_json(t)::text,0)::numeric),0)::text || ':' ||
      coalesce(sum(hashtextextended(row_to_json(t)::text,1)::numeric),0)::text
      FROM public."{name}" t''') for name in sorted(names) if name!="_prisma_migrations"}

def migration_ledger(runtime,values,tree):
    expected=sorted(f"{Path(p).parent.name}:{digest(data)}" for p,data in tree.items() if p.endswith("/migration.sql"))
    applied=query(runtime,values,'''SELECT migration_name || ':' || checksum FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name''').splitlines()
    all_count=query(runtime,values,'SELECT count(*) FROM "_prisma_migrations"')
    if applied!=expected or all_count!=str(len(expected)):
        raise ValueError("Database migration history differs from the reviewed source. No original data changed.")

def fresh_ports(values):
    ports=native.local_stack.free_ports()
    if set(ports)&{values["ZIPBOT_DB_PORT"],values["ZIPBOT_REDIS_PORT"],"3000","11435"}:
        raise ValueError("Could not reserve independent verification ports; retry.")
    return {**values,"ZIPBOT_DB_PORT":ports[0],"ZIPBOT_REDIS_PORT":ports[1]}

def migrate_clone(workspace,stage,old,new,values):
    """Return a private migrated clone; original storage is never opened."""
    runtime=native.packaged_runtime()
    root=native.data_root(workspace)
    clean_stores(root,runtime,values)
    original=manifest(root)
    size=sum(entry[2] for entry in original.values() if len(entry)==3)
    if shutil.disk_usage(root).free < size+512*1024**2:
        raise ValueError("Free enough storage for a full private database copy before updating.")
    holder=Path(tempfile.mkdtemp(prefix=".native-migration.",dir=workspace.parent))
    clone=holder/"native-store"
    # Keep a failed clone if shutdown is uncertain. Never delete potentially
    # live databases or use a shared service. The original remains untouched.
    print(json.dumps({"kind":"status","text":"Making a private verified copy of your local data…"}),flush=True)
    shutil.copytree(root,clone)
    if manifest(clone)!=original or manifest(root)!=original:
        raise ValueError("The private backup copy could not be verified. Original data retained.")
    private_ports=fresh_ports(values)
    config=clone/"valkey.conf"
    if not config.is_file() or config.is_symlink():
        raise ValueError("Missing reviewed native queue configuration.")
    config.unlink()
    print(json.dumps({"kind":"status","text":"Preparing the reviewed update. Your original data is unchanged."}),flush=True)
    subprocess.run(["pnpm","--filter","botstack...","--fail-if-no-match","install","--frozen-lockfile","--ignore-scripts"],cwd=stage,check=True,timeout=300,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    print(json.dumps({"kind":"status","text":"Restoring and checking your private database copy…"}),flush=True)
    with native.running(clone,runtime,private_ports):
        migration_ledger(runtime,private_ports,old)
        before_names=table_names(runtime,private_ports)
        if "LocalRoutineDispatch" in before_names:
            raise ValueError("Unexpected local scheduler table before migration.")
        before=fingerprint(runtime,private_ports,before_names)
        db,redis=native.local_stack.urls(private_ports)
        env={**native.clean_env(),"DATABASE_URL":db,"DATABASE_URL_UNPOOLED":db,"REDIS_URL":redis,"ZIPBOT_MODEL_MODE":"ollama_local"}
        subprocess.run(["pnpm","exec","prisma","migrate","deploy"],cwd=stage,env=env,check=True,timeout=120,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        migration_ledger(runtime,private_ports,new)
        if table_names(runtime,private_ports)!=before_names|{"LocalRoutineDispatch"} or fingerprint(runtime,private_ports,before_names)!=before:
            raise ValueError("Migrated copy differs from the original history; no original data changed.")
        if query(runtime,private_ports,'SELECT count(*) FROM "LocalRoutineDispatch"')!="0":
            raise ValueError("Unexpected local routine rows in migrated copy.")
    clean_stores(clone,runtime,private_ports)
    # Reinstall the original reviewed queue configuration: when the clone
    # becomes active its directory and port return to the original identity.
    shutil.copy2(root/"valkey.conf",config)
    if manifest(root)!=original:
        raise ValueError("Original native store changed during verification. Migration refused.")
    print(json.dumps({"kind":"status","text":"Your history was verified on the updated copy. Keeping the original backup."}),flush=True)
    return clone

def write_journal(base,previous,current):
    if not NAME.fullmatch(previous) or not NAME.fullmatch(current):
        raise ValueError("Invalid migration version.")
    path=base/JOURNAL
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"w") as f:
        json.dump({"previous":previous,"current":current},f)
        f.flush();os.fsync(f.fileno())
    sync_dir(base)

def sync_dir(path):
    fd=os.open(path,os.O_RDONLY)
    try:os.fsync(fd)
    finally:os.close(fd)

def journal_versions(base):
    obj=json.loads(native.local_stack.private_read(base/JOURNAL))
    if not isinstance(obj,dict) or set(obj)!={"previous","current"} or not all(isinstance(x,str) and NAME.fullmatch(x) for x in obj.values()):
        raise ValueError("Unrecognized migration recovery record. Original data retained.")
    return obj["previous"],obj["current"]

def recover(base):
    """Idempotent rollback after interruption. Never deletes either copy."""
    previous,current=journal_versions(base)
    workspace=base/"workspace"
    source_backup=base/("previous-"+previous)
    active=base/"native-store"
    store_backup=base/("previous-native-"+previous)
    failed_store=base/("failed-native-"+current)
    failed_source=base/("failed-source-"+current)
    candidates=(workspace,source_backup,active,store_backup,failed_store,failed_source)
    if any(p.is_symlink() or (p.exists() and not p.is_dir()) for p in candidates):
        raise ValueError("Unexpected recovery path; no data changed.")
    original=store_backup if store_backup.is_dir() else active
    if not (original/native.local_stack.FILE).is_file():
        raise ValueError("Original native store is missing. Preserve all recovery folders.")
    values=native.local_stack.config(original)
    for port in (3000,11435,values["ZIPBOT_DB_PORT"],values["ZIPBOT_REDIS_PORT"]):
        native.verify_free(port)
    # Restore exact pre-migration source and store, preserving any migrated
    # candidate if it reached the active location before a crash.
    if store_backup.is_dir():
        if active.exists():
            if failed_store.exists():raise ValueError("Recovery copy already exists; review before retrying.")
            os.rename(active,failed_store)
        os.rename(store_backup,active)
        sync_dir(base)
    if source_backup.is_dir():
        if workspace.exists():
            if failed_source.exists():raise ValueError("Recovery source copy already exists; review before retrying.")
            if native.local_stack.private_read(workspace/".zipbot-package-source").strip()!=current:
                raise ValueError("Unexpected active source version. Preserve recovery folders.")
            os.rename(workspace,failed_source)
        os.rename(source_backup,workspace)
        sync_dir(base)
    if native.local_stack.private_read(workspace/".zipbot-package-source").strip()!=previous or native.existing_values(workspace)!=values:
        raise ValueError("Could not verify original identity; migration remains locked for recovery.")
    native.local_stack.verify_app_env(workspace,values)
    (base/JOURNAL).unlink()
    sync_dir(base)
    return "Previous ZipBot installation recovered. Original history retained. Retry update after reviewing the recovery copies."

def commit(workspace,stage,clone,previous,current):
    base=workspace.parent
    root=native.data_root(workspace)
    source_backup=base/("previous-"+previous)
    store_backup=base/("previous-native-"+previous)
    for p in (source_backup,store_backup,base/("failed-native-"+current),base/("failed-source-"+current)):
        if p.exists() or p.is_symlink():raise ValueError("A previous migration backup exists. Preserve it before retrying.")
    write_journal(base,previous,current)
    try:
        os.rename(workspace,source_backup);sync_dir(base)
        os.rename(root,store_backup);sync_dir(base)
        os.rename(clone,root);sync_dir(base)
        os.rename(stage,workspace);sync_dir(base)
        if native.local_stack.private_read(workspace/".zipbot-package-source").strip()!=current:
            raise ValueError("Updated source identity did not match.")
        actual=native.existing_values(workspace)
        if actual!=native.local_stack.config(store_backup):
            raise ValueError("Migrated store identity did not match the original.")
        native.local_stack.verify_app_env(workspace,actual)
        (base/JOURNAL).unlink()
        sync_dir(base)
    except BaseException:
        if (base/JOURNAL).exists():recover(base)
        raise
    return "Updated and verified your native database copy. The original source and database are retained as private backups. Start ZipBot to continue."

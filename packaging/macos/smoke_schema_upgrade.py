"""Disposable Mac: exact old source/package launcher → actual current DMG migration."""
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import native_migration as migration
import native_stores as native
from smoke_native_app import Session,make_client,signup,start_bot,chat,call,query,require_closed,queue_persistence,MARK

PREVIOUS="cc14b7cf4b780ac9444efd83822359d1f4110211"

def set_queue_fixture(values):
    def resp(*args):
        return b"*"+str(len(args)).encode()+b"\r\n"+b"".join(b"$"+str(len(x)).encode()+b"\r\n"+x+b"\r\n" for x in args)
    with socket.create_connection(("127.0.0.1",int(values["ZIPBOT_REDIS_PORT"])),timeout=2) as sock:
        stream=sock.makefile("rb")
        sock.sendall(resp(b"AUTH",values["ZIPBOT_REDIS_PASSWORD"].encode()))
        assert stream.readline(256)==b"+OK\r\n"
        sock.sendall(resp(b"SET",b"zipbot:private-mac-persistence",b"fixture-persistent"))
        assert stream.readline(256)==b"+OK\r\n"

def main():
    if sys.platform!="darwin" or len(sys.argv)!=3:
        raise SystemExit("Disposable Mac only: smoke_schema_upgrade.py /path/to/new/ZipBot.app /path/to/old/source/repo")
    resources=Path(sys.argv[1]).resolve()/"Contents/Resources"
    previous=Path(sys.argv[2]).resolve()
    assert subprocess.check_output(["git","-C",str(previous),"rev-parse","HEAD"],text=True).strip()==PREVIOUS
    runtime=resources/"runtime/x64/native"
    if os.uname().machine=="arm64":runtime=resources/"runtime/arm64/native"
    with tempfile.TemporaryDirectory(prefix="zipbot-native-migration-") as tmp:
        temp=Path(tmp);home=temp/"Home";home.mkdir(mode=0o700)
        old=temp/"OldResources";old.mkdir(mode=0o700)
        # Same pinned runtime; the old source archive and launcher are exactly
        # the earlier public commit. No synthetic schema version marker.
        (old/"runtime").symlink_to(resources/"runtime",target_is_directory=True)
        with (old/"source.tar").open("wb") as f:
            subprocess.run(["git","-C",str(previous),"archive","--format=tar",PREVIOUS],stdout=f,check=True)
        subprocess.run(["gzip","-n",str(old/"source.tar")],check=True)
        (old/"source-commit").write_text(PREVIOUS+"\n")
        (old/"source.sha256").write_text(migration.digest((old/"source.tar.gz").read_bytes())+"  source.tar.gz\n")
        for action in ("Start","Free","Stop","Update"):
            shutil.copy2(previous/"packaging/macos/launch.command",old/(action+".command"))
        workspace=home/"Library/Application Support/ZipBot/workspace"
        client=make_client()
        session=Session(old,home)
        try:
            session.wait_ready()
            assert session.code
            owner=signup(client,session.code,"native-upgrade-fixture@example.invalid")
            bot=start_bot(client)
            values=native.existing_values(workspace)
            thread=query(runtime,values,f'SELECT id FROM "Thread" WHERE "botId"=\'{bot}\'')
            assert re.fullmatch(r"[A-Za-z0-9_-]{10,100}",thread)
            status,_=chat(client,bot,thread,"Reply exactly with "+MARK+".")
            assert status==200,status
            count_sql=f'SELECT count(*) FROM "Message" m, jsonb_array_elements(m.parts) p WHERE m."threadId"=\'{thread}\' AND m.role=\'assistant\' AND p->>\'text\'=\'{MARK}\''
            assert query(runtime,values,count_sql)=="1"
            assert query(runtime,values,'SELECT count(*) FROM "_prisma_migrations"')=="12"
            set_queue_fixture(values)
            print("Exact previous native source: real local Qwen conversation, owner and 12 migrations verified.",flush=True)
        finally:session.stop()
        require_closed(values)
        original=migration.manifest(native.data_root(workspace))
        model_cache=workspace.parent/"model-runtime/.zipbot-models"
        inode=model_cache.stat().st_ino
        result=subprocess.run(["/bin/bash",str(resources/"Update.command"),"--desktop"],env={**os.environ,"HOME":str(home)},capture_output=True,text=True,timeout=600)
        if result.returncode:
            messages=[]
            for line in result.stdout.splitlines():
                try:
                    event=json.loads(line)
                    if event.get("kind")=="error":messages.append(event.get("text",""))
                except ValueError:pass
            raise RuntimeError("Actual schema update failed: "+"; ".join(messages)+" "+result.stderr[-500:])
        print("Actual update entry point completed reviewed schema migration on restored native copy.",flush=True)
        assert migration.manifest(workspace.parent/("previous-native-"+PREVIOUS))==original
        assert (workspace.parent/("previous-"+PREVIOUS)).is_dir()
        assert not (workspace.parent/migration.JOURNAL).exists()
        assert native.existing_values(workspace)==values
        assert model_cache.stat().st_ino==inode
        restarted=Session(resources,home)
        try:
            restarted.wait_ready()
            code,body=call(client,"/api/auth/get-session")
            assert code==200 and json.loads(body)["user"]["id"]==owner
            assert start_bot(client)==bot
            assert query(runtime,values,count_sql)=="1"
            assert query(runtime,values,'SELECT count(*) FROM "_prisma_migrations"')=="13"
            assert query(runtime,values,'SELECT count(*) FROM "LocalRoutineDispatch"')=="0"
            queue_persistence(values)
            print("Actual schema upgrade retained signed-in owner, assistant, exact conversation, model cache and persistent Valkey data; untouched original backup verified byte-for-byte.",flush=True)
        finally:restarted.stop()
        require_closed(values)
        print("Migrated native app stopped cleanly; all private store ports closed.",flush=True)

if __name__=="__main__":main()

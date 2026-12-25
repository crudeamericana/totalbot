"""Disposable Linux real native-store upgrade smoke; no customer data or external API.
Run with the reviewed pinned PostgreSQL/pgvector/Valkey runtime and Node/pnpm.
Fetch previous commit cc14b7cf4b780ac9444efd83822359d1f4110211 first.
"""
import io, os, pathlib, subprocess, sys, tarfile, tempfile, shutil
from unittest.mock import patch
if sys.platform!="linux" or "ZIPBOT_NATIVE_RUNTIME" not in os.environ:
    raise SystemExit("Disposable Linux runtime path required")
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"packaging/macos"))
import native_migration as migration
import native_stores as native
import upgrade
previous="cc14b7cf4b780ac9444efd83822359d1f4110211"
runtime=pathlib.Path(os.environ["ZIPBOT_NATIVE_RUNTIME"]).resolve()
def extract(commit,dest):
    src=subprocess.check_output(["git","archive","--format=tar",commit],cwd=ROOT)
    with tarfile.open(fileobj=io.BytesIO(src),mode="r:") as tar:tar.extractall(dest,filter="data")
with tempfile.TemporaryDirectory(prefix="native-migration-linux-") as tmp:
    base=pathlib.Path(tmp);workspace=base/"workspace";stage=base/".prepare.fixture";workspace.mkdir(mode=0o700);stage.mkdir(mode=0o700)
    extract(previous,workspace);extract("HEAD",stage)
    for path in ("packaging/macos/native_migration.py","packaging/macos/upgrade.py"):
        shutil.copy2(ROOT/path,stage/path)
    for p,v in ((workspace,previous),(stage,"b"*40)):
        marker=p/upgrade.MARKER;marker.write_text(v+"\n");marker.chmod(0o600)
    root,values=native.prepare(workspace)
    db,redis=native.local_stack.urls(values)
    env=workspace/".env";env.write_text(f'DATABASE_URL="{db}"\nREDIS_URL="{redis}"\n');env.chmod(0o600)
    install=["pnpm","--filter","botstack...","--fail-if-no-match","install","--frozen-lockfile","--ignore-scripts"]
    subprocess.run(install,cwd=workspace,check=True,stdout=subprocess.DEVNULL)
    with native.running(root,runtime,values):
        subprocess.run(["pnpm","exec","prisma","migrate","deploy"],cwd=workspace,env={**os.environ,"DATABASE_URL":db,"DATABASE_URL_UNPOOLED":db,"REDIS_URL":redis,"ZIPBOT_MODEL_MODE":"ollama_local"},check=True,stdout=subprocess.DEVNULL)
        native.pg_query(runtime,values,"zipbot",'''INSERT INTO "user"(id,name,email,"updatedAt") VALUES('fixture-owner','Fixture','fixture@example.invalid',now());
          INSERT INTO "Bot"(id,"ownerId",name,"nameKey",palette,shape,"isMain") VALUES('fixture-bot','fixture-owner','Zip','zip','teal','ghost',true);
          INSERT INTO "Thread"(id,"botId") VALUES('fixture-thread','fixture-bot');
          INSERT INTO "Message"(id,"threadId","botId",role,parts) VALUES('fixture-message','fixture-thread','fixture-bot','assistant','[{"type":"text","text":"ORIGINAL SYNTHETIC HISTORY"}]');
          INSERT INTO "Routine"(id,"botId",name,cron,timezone,prompt) VALUES('fixture-routine','fixture-bot','Fixture','0 9 * * *','UTC','Synthetic only');
          INSERT INTO "Run"(id,"botId",source,"sourceId",status) VALUES('fixture-run','fixture-bot','routine','fixture-routine','succeeded');''')
        print("Old actual 12-migration PostgreSQL with synthetic conversation and routine rows",flush=True)
    original=migration.manifest(root)
    if sys.argv[1:]==["--inject-mismatch"]:
        actual=migration.fingerprint
        seen={"calls":0}
        def mismatched(*args,**kwargs):
            result=actual(*args,**kwargs)
            seen["calls"]+=1
            if seen["calls"]==2:result["Message"]="synthetic-mismatch"
            return result
        with patch.object(migration,"fingerprint",side_effect=mismatched):
            try:upgrade.upgrade(workspace,stage)
            except ValueError as exc:assert "differs from the original history" in str(exc),str(exc)
            else:raise AssertionError("Mismatch did not prevent migration activation")
        assert migration.manifest(root)==original
        assert not (base/migration.JOURNAL).exists()
        assert native.local_stack.private_read(workspace/upgrade.MARKER).strip()==previous
        with native.running(root,runtime,values):
            assert native.pg_query(runtime,values,"zipbot",'SELECT count(*) FROM "_prisma_migrations"')=="12"
            assert "ORIGINAL SYNTHETIC HISTORY" in native.pg_query(runtime,values,"zipbot",'SELECT parts::text FROM "Message"')
        print("Real native clone migration mismatch refused activation; original 12-migration DB reopened unchanged.",flush=True)
        raise SystemExit(0)
    if sys.argv[1:]:raise SystemExit("Unknown fixture option")
    print(upgrade.upgrade(workspace,stage),flush=True)
    assert migration.manifest(base/("previous-native-"+previous))==original
    assert native.existing_values(workspace)==values
    with native.running(root,runtime,values):
        assert native.pg_query(runtime,values,"zipbot","SELECT count(*) FROM \"_prisma_migrations\"")=="13"
        assert "ORIGINAL SYNTHETIC HISTORY" in native.pg_query(runtime,values,"zipbot",'SELECT parts::text FROM "Message"')
        assert native.pg_query(runtime,values,"zipbot",'SELECT count(*) FROM "Run" WHERE id=\'fixture-run\'')=="1"
        assert native.pg_query(runtime,values,"zipbot",'SELECT count(*) FROM "LocalRoutineDispatch"')=="0"
    print("Real Linux native PostgreSQL+Valkey restored-copy migration, original byte-for-byte backup, synthetic history and clean restart verified",flush=True)

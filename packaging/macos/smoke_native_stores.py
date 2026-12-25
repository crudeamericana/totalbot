"""Real native store smoke on an isolated Mac runner; never a customer workspace."""
import os
from pathlib import Path
import socket
import sys
import tempfile

import native_stores as native

def main():
    if sys.platform!="darwin" or len(sys.argv)!=2:
        raise SystemExit("Run on a disposable macOS test runner with bundled runtime.")
    runtime=Path(sys.argv[1]).resolve()
    with tempfile.TemporaryDirectory(prefix="zipbot-native-smoke-") as tmp:
        workspace=Path(tmp)/"workspace";workspace.mkdir(mode=0o700)
        root,values=native.prepare(workspace)
        with native.running(root,runtime,values):
            assert native.pg_query(runtime,values,"zipbot","SELECT '[1,2,3]'::vector <-> '[1,2,3]'::vector")=="0"
            native.pg_query(runtime,values,"zipbot","CREATE TABLE zipbot_fixture (v text)")
            native.pg_query(runtime,values,"zipbot","INSERT INTO zipbot_fixture VALUES ('fixture-history')")
            assert native.queue_ping(values)
        for key in ("ZIPBOT_DB_PORT","ZIPBOT_REDIS_PORT"):native.verify_free(values[key])
        assert native.existing_values(workspace)==values
        with native.running(root,runtime,values):
            assert native.pg_query(runtime,values,"zipbot","SELECT v FROM zipbot_fixture")=="fixture-history"
            assert native.queue_ping(values)
        for key in ("ZIPBOT_DB_PORT","ZIPBOT_REDIS_PORT"):native.verify_free(values[key])
        print("Real private PostgreSQL+pgvector and Valkey started, authenticated, stopped and reopened persistent history.")
if __name__=="__main__":main()

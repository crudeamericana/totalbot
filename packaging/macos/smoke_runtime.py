"""Opt-in disposable Mac runner smoke of pinned Ollama and real local inference.
No system install, paid provider, user credentials, external app/tool or database.
"""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import ollama_runtime

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from tools import local_models

def main():
    if sys.platform!="darwin" or len(sys.argv)!=2 or sys.argv[1] not in ("--runtime-only","--model"):
        raise SystemExit("Run only on an isolated macOS test machine.")
    if __import__("shutil").which("ollama"):
        raise SystemExit("Expected a fresh Mac runtime fixture, not an existing Ollama installation.")
    with tempfile.TemporaryDirectory(prefix="zipbot-mac-smoke-") as tmp:
        root=Path(tmp)/"workspace"
        root.mkdir(mode=0o700)
        binary=ollama_runtime.ensure(root,lambda _:True,lambda kind,**data:print(kind,data.get("text",""),flush=True))
        assert binary.parent.parent.parent == root.parent
        os.environ["PATH"]=str(binary.parent)+os.pathsep+os.environ["PATH"]
        proc,_=local_models.start_daemon(root,str(binary))
        try:
            version=local_models.request("/api/version")["version"]
            assert version==ollama_runtime.VERSION,version
            print("Verified actual private Mac Ollama runtime",version,flush=True)
        finally:
            local_models.stop_daemon(proc)
        if sys.argv[1]=="--runtime-only":
            return
        if local_models.fit(local_models.catalog()[0],local_models.hardware(root))!="likely":
            raise SystemExit("The reviewed Qwen3 model does not fit this runner's measured memory/storage. No model download or inference.")
        with local_models.prepare(root,lambda question,default:"1",lambda _:True) as model:
            assert model==local_models.catalog()[0]["id"]
            subprocess.run(["pnpm","exec","vitest","run","src/server/model-access/local-model.live.test.ts","--reporter=verbose"],cwd=ROOT,
                           env={**os.environ,"ZIPBOT_RUN_LIVE_LOCAL_SMOKE":"1"},check=True,timeout=300)
            print("Actual Mac local model adapter reply and synthetic tool loop verified",flush=True)

if __name__=="__main__":
    main()

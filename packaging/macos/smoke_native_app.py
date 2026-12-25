"""Actual packaged Mac launcher, private registration, local reply and history upgrade.
For disposable CI only; all accounts, data, and stores are synthetic.
"""
import http.cookiejar
import json
import os
from pathlib import Path
import queue
import re
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import urlparse

import native_stores as native

ORIGIN="http://localhost:3000"
MARK="ZIPBOT-MAC-OK"

class Session:
    def __init__(self,resources,home,action="Start"):
        self.proc=subprocess.Popen(["/bin/bash",str(resources/(action+".command")),"--desktop"],
                                  env={**os.environ,"HOME":str(home)},stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
        self.events=queue.Queue()
        self.code=None
        def reader():
            for line in self.proc.stdout:
                try:self.events.put(json.loads(line))
                except ValueError:pass
            self.events.put({"kind":"exit"})
        threading.Thread(target=reader,daemon=True).start()
    def wait_ready(self):
        deadline=time.monotonic()+600
        while time.monotonic()<deadline:
            event=self.events.get(timeout=max(1,deadline-time.monotonic()))
            kind=event.get("kind")
            if kind=="prompt":
                options=event["options"]
                values=[x["value"] for x in options]
                value="YES" if "YES" in values else "1"
                if value not in values:raise RuntimeError("Reviewed starter does not fit this runner.")
                self.proc.stdin.write(json.dumps({"answer":value})+"\n");self.proc.stdin.flush()
            elif kind=="signup":self.code=event["code"]
            elif kind=="ready":return
            elif kind=="status":print("Launcher:",event.get("text",""),flush=True)
            elif kind=="error":raise RuntimeError(event.get("text","Native launcher failed."))
            elif kind=="exit":raise RuntimeError("Native launcher exited before ready.")
        raise RuntimeError("Native app startup deadline exceeded.")
    def stop(self):
        if self.proc.poll() is None:
            self.proc.send_signal(signal.SIGINT)
            self.proc.wait(timeout=90)

def make_client():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

def call(client,path,data=None,headers=None,timeout=30):
    body=None if data is None else json.dumps(data).encode()
    req=urllib.request.Request(ORIGIN+path,data=body,headers={"Origin":ORIGIN,"Content-Type":"application/json",**(headers or {})})
    try:
        with client.open(req,timeout=timeout) as response:return response.status,response.read(8*1024**2)
    except urllib.error.HTTPError as e:return e.code,e.read(65536)

def signup(client,code,email):
    data={"name":"Fixture Owner","email":email,"password":secrets.token_urlsafe(24)}
    status,_=call(client,"/api/auth/sign-up/email",data,{"x-zipbot-signup-code":"wrong"})
    assert status==403,status
    status,body=call(client,"/api/auth/sign-up/email",data,{"x-zipbot-signup-code":code})
    assert status==200,status
    return json.loads(body)["user"]["id"]

def start_bot(client):
    status,body=call(client,"/api/trpc/bots.start",{"json":None})
    assert status==200,status
    value=json.loads(body)["result"]["data"]["json"]["id"]
    assert re.fullmatch(r"[A-Za-z0-9_-]{10,100}",value)
    return value

def query(runtime,values,sql):
    return native.pg_query(runtime,values,"zipbot",sql)

def queue_persistence(values):
    def resp(*args):
        return b"*"+str(len(args)).encode()+b"\r\n"+b"".join(b"$"+str(len(x)).encode()+b"\r\n"+x+b"\r\n" for x in args)
    with socket.create_connection(("127.0.0.1",int(values["ZIPBOT_REDIS_PORT"])),timeout=2) as sock:
        stream=sock.makefile("rb")
        sock.sendall(resp(b"AUTH",values["ZIPBOT_REDIS_PASSWORD"].encode()))
        assert stream.readline(256)==b"+OK\r\n"
        sock.sendall(resp(b"GET",b"zipbot:private-mac-persistence"))
        assert stream.readline(256)==b"$18\r\n"
        assert stream.readline(256)==b"fixture-persistent\r\n"

def chat(client,bot,thread,text):
    return call(client,"/api/chat",{"id":thread,"botId":bot,"message":{"id":secrets.token_hex(16),"role":"user","parts":[{"type":"text","text":text}]}},timeout=310)

def require_closed(values):
    ports=[values["ZIPBOT_DB_PORT"],values["ZIPBOT_REDIS_PORT"],3000,11435]
    for port in ports:
        deadline=time.monotonic()+20
        while True:
            try:
                native.verify_free(port)
                break
            except ValueError:
                if time.monotonic()>=deadline:raise RuntimeError(f"Fixture local port {port} still occupied after supervised stop.")
                time.sleep(.25)

def update_package(resources,home,workspace):
    (workspace/".zipbot-package-source").write_text("a"*40+"\n")
    result=subprocess.run(["/bin/bash",str(resources/"Update.command"),"--desktop"],env={**os.environ,"HOME":str(home)},capture_output=True,text=True,timeout=180)
    if result.returncode:
        messages=[]
        for line in result.stdout.splitlines():
            try:
                event=json.loads(line)
                if event.get("kind")=="error":messages.append(event.get("text",""))
            except ValueError:pass
        # Fixture only: the upgrade emits fixed safe errors, never private keys.
        if result.stderr:messages.append(result.stderr[-1000:])
        raise RuntimeError("Compatible update failed: "+"; ".join(messages))

def free_smoke(resources,runtime):
    with tempfile.TemporaryDirectory(prefix="zipbot-native-free-") as tmp:
        home=Path(tmp)/"Home";home.mkdir(mode=0o700)
        workspace=home/"Library/Application Support/ZipBot/workspace"
        session=Session(resources,home,"Free")
        try:
            session.wait_ready()
            assert session.code
            client=make_client()
            signup(client,session.code,"mac-zipbot-free-fixture@example.invalid")
            bot=start_bot(client)
            status,body=call(client,"/api/model-access/owner",{"action":"status"})
            assert status==200,status
            model=json.loads(body)
            assert model["mode"]=="free" and not model["connected"] and not model["gatewayAvailable"],model
            status,body=call(client,"/api/model-access/owner",{"action":"connect"})
            assert status==200,status
            url=urlparse(json.loads(body)["url"])
            assert url.scheme=="https" and url.netloc=="openrouter.ai" and url.path=="/auth"
            # No external navigation, sign-up, consent, token exchange, or inference.
            values=native.existing_values(workspace)
            assert query(runtime,values,f'SELECT count(*) FROM "Bot" WHERE id=\'{bot}\'')=="1"
            print("Actual ARM native free entry point, private account, assistant and official OpenRouter authorization redirect verified; no provider account contacted.",flush=True)
            greeting=query(runtime,values,f'SELECT m.parts::text FROM "Message" m JOIN "Thread" t ON m."threadId"=t.id WHERE t."botId"=\'{bot}\' AND m.role=\'assistant\'')
            assert "ZipBot" in greeting
        finally:session.stop()
        require_closed(values)
        update_package(resources,home,workspace)
        assert native.existing_values(workspace)==values
        resumed=Session(resources,home,"Free")
        try:
            resumed.wait_ready()
            assert start_bot(client)==bot
            assert query(runtime,values,f'SELECT m.parts::text FROM "Message" m JOIN "Thread" t ON m."threadId"=t.id WHERE t."botId"=\'{bot}\' AND m.role=\'assistant\'')==greeting
            print("Actual ARM same-schema source upgrade retained signed-in assistant and persisted conversation greeting.",flush=True)
        finally:resumed.stop()
        require_closed(values)

def main():
    if sys.platform!="darwin" or len(sys.argv) not in (2,3):
        raise SystemExit("Disposable macOS only: smoke_native_app.py /path/to/ZipBot.app")
    resources=Path(sys.argv[1]).resolve()/"Contents/Resources"
    runtime=resources/"runtime/x64/native"
    if os.uname().machine=="arm64":runtime=resources/"runtime/arm64/native"
    if len(sys.argv)==3:
        if sys.argv[2]!="--free-only":raise SystemExit("Unknown smoke option")
        free_smoke(resources,runtime)
        return
    with tempfile.TemporaryDirectory(prefix="zipbot-mac-app-") as tmp:
        home=Path(tmp)/"Home";home.mkdir(mode=0o700)
        workspace=home/"Library/Application Support/ZipBot/workspace"
        session=Session(resources,home)
        client=make_client()
        try:
            session.wait_ready()
            assert session.code
            owner=signup(client,session.code,"mac-zipbot-fixture@example.invalid")
            bot=start_bot(client)
            values=native.existing_values(workspace)
            thread=query(runtime,values,f'SELECT id FROM "Thread" WHERE "botId"=\'{bot}\'')
            assert re.fullmatch(r"[A-Za-z0-9_-]{10,100}",thread)
            status,_=chat(client,bot,thread,"Reply exactly with "+MARK+".")
            assert status==200,status
            count=query(runtime,values,f'SELECT count(*) FROM "Message" m, jsonb_array_elements(m.parts) p WHERE m."threadId"=\'{thread}\' AND m.role=\'assistant\' AND p->>\'text\'=\'{MARK}\'')
            assert count=="1",count
            print("Actual local Mac app first reply persisted.",flush=True)
            other=make_client();signup(other,session.code,"mac-zipbot-other@example.invalid")
            status,_=chat(other,bot,thread,"Do not disclose the other owner's history.")
            assert status in (401,403,404),status
            print("Cross-owner chat rejected.",flush=True)
            # Real app services, existing queue/routine dispatch path and Redis
            # locks, using a synthetic no-external-action routine only.
            import importlib.util
            spec=importlib.util.spec_from_file_location("fixture_setup",workspace/"setup.py")
            wizard=importlib.util.module_from_spec(spec);spec.loader.exec_module(wizard)
            env=wizard.local_runtime_env(native.local_stack.urls(values),"ollama_local")
            env.update({"ZIPBOT_LOCAL_MODEL":"qwen3:4b-q4_K_M","ZIPBOT_RUN_NATIVE_STORE_SMOKE":"1","ZIPBOT_FIXTURE_BOT_ID":bot,
                        "PATH":str(runtime.parent/"bin")+":"+str(runtime/"python/bin")+":"+os.environ["PATH"]})
            subprocess.run(["pnpm","exec","vitest","run","src/server/clients/native-store.live.test.ts","--reporter=verbose"],cwd=workspace,env=env,check=True,timeout=330)
        finally:session.stop()
        require_closed(values)
        # Simulate an earlier package marker on the same schema. Actual update
        # entry point stages the current reviewed source, keeps a full backup.
        model_cache=workspace.parent/"model-runtime/.zipbot-models"
        assert model_cache.is_dir()
        model_inode=model_cache.stat().st_ino
        update_package(resources,home,workspace)
        assert model_cache.stat().st_ino==model_inode
        assert native.existing_values(workspace)==values
        assert (workspace.parent/("previous-"+"a"*40)).is_dir()
        restarted=Session(resources,home)
        try:
            restarted.wait_ready()
            status,body=call(client,"/api/auth/get-session")
            assert status==200 and json.loads(body)["user"]["id"]==owner
            assert start_bot(client)==bot
            queue_persistence(values)
            count=query(runtime,values,f'SELECT count(*) FROM "Message" m, jsonb_array_elements(m.parts) p WHERE m."threadId"=\'{thread}\' AND m.role=\'assistant\' AND p->>\'text\'=\'{MARK}\'')
            assert count=="1",count
            print("Actual Mac same-schema package upgrade retained signed-in owner, assistant and exact first reply.",flush=True)
        finally:restarted.stop()
        require_closed(values)
        print("Native Mac app stopped; all private store ports closed.",flush=True)

if __name__=="__main__":main()

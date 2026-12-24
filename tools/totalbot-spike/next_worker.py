"""Bounded outbound worker for the integrated Next API. No provider secrets in args."""
import argparse, json, os, pathlib, re, urllib.request, urllib.error
from urllib.parse import urlparse
from worker import execute

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None
def call(base,credential,payload):
    parsed=urlparse(base)
    if parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ("","/"):
        raise ValueError("invalid control origin")
    if parsed.scheme!="https" and not(parsed.scheme=="http" and parsed.hostname in ("127.0.0.1","localhost")):
        raise ValueError("HTTPS required")
    headers={"Authorization":"Bearer "+credential,"Content-Type":"application/json"}
    bypass=os.environ.get("TOTALBOT_VERCEL_PROTECTION_BYPASS")
    origin=os.environ.get("TOTALBOT_VERCEL_BYPASS_ORIGIN")
    if bool(bypass)!=bool(origin):raise ValueError("incomplete Vercel protection configuration")
    if bypass:
        if parsed.scheme!="https" or base.rstrip("/")!=origin.rstrip("/") or not re.fullmatch(r"[A-Za-z0-9_-]{32,256}",bypass):
            raise ValueError("invalid Vercel protection configuration")
        headers["x-vercel-protection-bypass"]=bypass
    req=urllib.request.Request(base.rstrip("/")+"/api/computer/worker",
        data=json.dumps(payload).encode(),headers=headers)
    opener=urllib.request.build_opener(NoRedirect())
    with opener.open(req,timeout=15) as res:
        raw=res.read(65537)
    if len(raw)>65536:raise ValueError("oversized response")
    return json.loads(raw)
def once(base,device,root):
    job=call(base,device,{"action":"lease"})["job"]
    if job is None:return False
    identity={"id":job["id"],"lease":job["lease"]}
    call(base,device,{"action":"running",**identity})
    try:result=execute(root,job["payload"])
    except (OSError,ValueError):
        call(base,device,{"action":"failed",**identity})
        return True
    call(base,device,{"action":"succeeded",**identity,"result":result})
    return True
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("origin");parser.add_argument("workspace");parser.add_argument("--enroll",action="store_true")
    args=parser.parse_args()
    # Inject through a private process environment, not command-line arguments or logs.
    if args.enroll:
        enrollment=os.environ["TOTALBOT_ENROLLMENT"]
        result=call(args.origin,enrollment,{"action":"enroll"})
        # Never print credentials. Store once in a private file outside the worker's file scope.
        path=pathlib.Path(os.environ["TOTALBOT_DEVICE_FILE"]).resolve()
        root=pathlib.Path(args.workspace).resolve()
        if path==root or root in path.parents:raise ValueError("device file cannot be inside workspace")
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:f.write(result["device"])
        print("Device enrolled")
        return
    root=pathlib.Path(args.workspace).resolve()
    secret=pathlib.Path(os.environ["TOTALBOT_DEVICE_FILE"])
    if root in secret.resolve().parents or secret.stat().st_mode & 0o077:raise ValueError("unsafe credential file")
    device=secret.read_text().strip()
    print("Job processed" if once(args.origin,device,root) else "No job")
if __name__=="__main__":main()

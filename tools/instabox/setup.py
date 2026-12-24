"""Operator CLI for already-created InstaBox Linux VMs. Dry-run by default."""
import argparse,getpass,pathlib,re,shlex,subprocess
from urllib.parse import urlparse
ROOT=pathlib.Path(__file__).resolve().parents[2]
BASE="/data/home/.totalbot-worker"
WORKSPACE="/data/home/totalbot-workspace"
def checked_origin(origin):
    p=urlparse(origin)
    if p.scheme!="https" or not p.hostname or p.username or p.password or p.query or p.fragment or p.path not in ("","/"):
        raise ValueError("Provide an HTTPS origin with no path, credentials or query")
    return origin.rstrip("/")
def checked_machine(machine):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}",machine):raise ValueError("invalid machine name")
    return machine
def commands(machine,origin,seconds):
    machine=checked_machine(machine);origin=checked_origin(origin)
    if not 1<=seconds<=1800:raise ValueError("worker window must be 1-1800 seconds")
    setup=[["instabox","exec",machine,"--","install","-d","-m","0700",BASE,WORKSPACE]]
    files=[ROOT/"tools/totalbot-spike/worker.py",ROOT/"tools/totalbot-spike/next_worker.py",ROOT/"tools/instabox/bootstrap.py"]
    setup += [["instabox","cp",str(file),machine+":"+BASE+"/"+file.name] for file in files]
    run=["instabox","exec","--stdin",machine,"--","python3",BASE+"/bootstrap.py","--origin",origin,"--base",BASE,"--workspace",WORKSPACE,"--seconds",str(seconds)]
    return setup,run
def install(machine,origin,seconds,apply=False,enroll=False,replace=False):
    setup,run=commands(machine,origin,seconds)
    if replace and not enroll:raise ValueError("replace requires enrollment")
    if enroll:
        run=run+["--enroll"]
    if replace:run=run+["--replace-device"]
    if not apply:
        print("DRY RUN. No InstaBox calls, creation, wake or spend.")
        for cmd in setup+[run]: print(shlex.join(cmd))
        return
    if enroll:
        code=getpass.getpass("Paste one-use code from Totalbot > Computer (not logged): ")
        if len(code)!=43:raise ValueError("invalid enrollment code")
    else:code=""
    for cmd in setup:subprocess.run(cmd,check=True)
    subprocess.run(run,input=(code+"\n").encode() if enroll else b"",check=True)
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--machine",required=True)
    p.add_argument("--origin",required=True)
    p.add_argument("--seconds",type=int,default=30)
    p.add_argument("--apply",action="store_true",help="actually wake/install/run on this existing VM")
    p.add_argument("--enroll",action="store_true",help="explicitly enroll a fresh machine")
    p.add_argument("--replace-device",action="store_true",help="replace previously enrolled local credential after owner re-enrollment")
    a=p.parse_args()
    install(a.machine,a.origin,a.seconds,a.apply,a.enroll,a.replace_device)
if __name__=="__main__":main()

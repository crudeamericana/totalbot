"""Remote Linux bootstrap. No cloud API credentials or public inbound ports."""
import argparse, getpass, os, pathlib, sys, time, urllib.error
from next_worker import call, once

def private_dir(path):
    p=pathlib.Path(path)
    if p.is_symlink():raise ValueError("unsafe directory")
    p.mkdir(mode=0o700,parents=True,exist_ok=True)
    if p.stat().st_uid!=os.getuid() or p.stat().st_mode & 0o077:raise ValueError("directory must be owned and private")
    return p.resolve()
def ensure_scope(base,workspace):
    private=private_dir(base);root=private_dir(workspace)
    if private==root or private in root.parents or root in private.parents:
        raise ValueError("worker credential directory and workspace must be disjoint")
    return private,root
def enroll(origin,base,workspace,secret,replace=False):
    private,root=ensure_scope(base,workspace)
    file=private/"device"
    # Don't burn a fresh enrollment against an already-installed device.
    if file.is_symlink() or (file.exists() and not replace):raise ValueError("device already enrolled; use owner-approved re-enrollment")
    result=call(origin,secret,{"action":"enroll"})
    device=result["device"]
    if not isinstance(device,str) or len(device)!=43:raise ValueError("invalid enrollment result")
    import tempfile
    fd,temp=tempfile.mkstemp(prefix=".device-",dir=private)
    try:
        with os.fdopen(fd,"w") as f:f.write(device)
        # Atomic replacement only following a successful enrollment.
        if replace:os.replace(temp,file)
        else:os.link(temp,file);os.unlink(temp)
    finally:
        if os.path.exists(temp):os.unlink(temp)
    # No credential or file contents in stdout.
    return root
def device_credential(base,workspace):
    private,root=ensure_scope(base,workspace);path=private/"device"
    fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
    with os.fdopen(fd,"r") as f:
        st=os.fstat(f.fileno())
        if st.st_uid!=os.getuid() or st.st_mode & 0o077:raise ValueError("unsafe device credential")
        value=f.read(161).strip()
    if len(value)!=43:raise ValueError("device credential invalid")
    return value,root
def run(origin,base,workspace,seconds,poll=15):
    if not 1<=seconds<=1800:raise ValueError("run must be 1 to 1800 seconds")
    if poll<5:raise ValueError("poll too frequent")
    device,root=device_credential(base,workspace)
    deadline=time.monotonic()+seconds
    count=0
    while True:
        try:
            if once(origin,device,root):count+=1
        except urllib.error.HTTPError as exc:
            # A denied device should stop instead of generating indefinite requests.
            if exc.code in (400,401,403):raise ValueError("device rejected; inspect owner dashboard") from None
            print("Control server temporarily unavailable",file=sys.stderr)
        except (OSError,ValueError):
            # An uncertain side effect must not be replayed inside this loop.
            raise ValueError("Worker stopped; reconcile job status before retry") from None
        if time.monotonic()>=deadline:break
        time.sleep(min(poll,max(0,deadline-time.monotonic())))
    return count
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--origin",required=True)
    parser.add_argument("--base",required=True)
    parser.add_argument("--workspace",required=True)
    parser.add_argument("--enroll",action="store_true")
    parser.add_argument("--replace-device",action="store_true")
    parser.add_argument("--seconds",type=int,default=30)
    args=parser.parse_args()
    if args.replace_device and not args.enroll:raise ValueError("replace requires enrollment")
    if args.enroll:
        code=getpass.getpass("One-use enrollment code: ") if sys.stdin.isatty() else sys.stdin.readline().strip()
        if len(code)!=43:raise ValueError("invalid enrollment code")
        enroll(args.origin,args.base,args.workspace,code,args.replace_device)
        print("Device enrolled")
    count=run(args.origin,args.base,args.workspace,args.seconds)
    print(f"Worker window finished; jobs processed: {count}")
if __name__=="__main__":main()

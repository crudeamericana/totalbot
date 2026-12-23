"""Outbound-only local proof worker. No shell, browser, or external actions."""
import hashlib, json, os, pathlib, urllib.request
def post(base,path,token,payload):
    req=urllib.request.Request(base+path,data=json.dumps(payload).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=10) as res: return json.load(res)
def execute(root,payload):
    root=pathlib.Path(root).resolve()
    # The dedicated workspace must not be shared with untrusted processes.
    rel=pathlib.PurePath(payload["path"])
    if rel.is_absolute() or ".." in rel.parts or not rel.parts: raise ValueError("invalid path")
    target=(root/rel).resolve()
    if root not in target.parents: raise ValueError("outside root")
    if payload["op"]=="write_file":
        value=payload.get("text")
        if not isinstance(value,str) or len(value.encode())>32768: raise ValueError("invalid content")
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(value,encoding="utf-8")
    elif payload["op"] not in {"read_file","sha256"}: raise ValueError("unsupported operation")
    with target.open("rb") as file: content=file.read(32769)
    if len(content)>32768: raise ValueError("too large")
    result={"path":str(rel),"sha256":hashlib.sha256(content).hexdigest(),"bytes":len(content)}
    if payload["op"]=="read_file": result["text"]=content.decode()
    return result
def once(base,token,root):
    job=post(base,"/lease",token,{})["job"]
    if job is None:return False
    auth={"id":job["id"],"lease":job["lease"]}
    post(base,"/update",token,{**auth,"action":"running"})
    try: result=execute(root,job["payload"]);state="succeeded"
    except (OSError,ValueError): result={"reason":"file operation rejected"};state="failed"
    post(base,"/update",token,{**auth,"action":state,"result":result})
    return True

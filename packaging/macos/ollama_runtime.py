"""Explicit one-click install of a single reviewed official macOS Ollama runtime."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from urllib.parse import urlparse

VERSION="0.40.25"
URL=f"https://github.com/ollama/ollama/releases/download/v{VERSION}/ollama-darwin.tgz"
SHA256="156f23311c9c6fe4c103f9f8dcbb9333856993d670991ab77205cfe23eadd988"
MAX_ARCHIVE=200*1024**2
MAX_EXPANDED=700*1024**2

class OfficialRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        parsed=urlparse(newurl)
        if parsed.scheme!="https" or parsed.hostname not in ("github.com","release-assets.githubusercontent.com","objects.githubusercontent.com") or parsed.username or parsed.password:
            raise ValueError("Unexpected runtime download redirect.")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def archive_digest(path):
    digest=hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda:file.read(1024**2),b""):
            digest.update(chunk)
    return digest.hexdigest()

def validate_members(path):
    with tarfile.open(path,"r:gz") as archive:
        entries=archive.getmembers()
    names={entry.name for entry in entries}
    links={entry.name for entry in entries if entry.issym()}
    if len(entries)>256 or len(names)!=len(entries) or sum(entry.size for entry in entries)>MAX_EXPANDED or "ollama" not in names:
        raise ValueError("Unexpected runtime archive layout.")
    for item in entries:
        name=PurePosixPath(item.name)
        if name.is_absolute() or ".." in name.parts or not name.parts or any(str(parent) in links for parent in name.parents):
            raise ValueError("Unsafe runtime archive path.")
        if item.issym():
            target=PurePosixPath(item.linkname)
            # The reviewed release contains only same-directory dylib aliases.
            if len(target.parts)!=1 or target.is_absolute() or ".." in target.parts or str(name.parent/target) not in names:
                raise ValueError("Unsafe runtime archive link.")
        elif not (item.isfile() or item.isdir()):
            raise ValueError("Unsafe runtime archive member.")

def download(path, emit):
    opener=urllib.request.build_opener(OfficialRedirect())
    digest=hashlib.sha256()
    total=0
    latest=-1
    with opener.open(URL,timeout=30) as response,path.open("xb") as output:
        while True:
            chunk=response.read(1024**2)
            if not chunk: break
            total+=len(chunk)
            if total>MAX_ARCHIVE:
                raise ValueError("Runtime download exceeds the reviewed size limit.")
            digest.update(chunk); output.write(chunk)
            mark=total//(20*1024**2)
            if mark!=latest:
                emit("status",text=f"Downloading private Ollama runtime: {total//1024**2} MB received")
                latest=mark
    if digest.hexdigest()!=SHA256: raise ValueError("Ollama runtime checksum mismatch; no installation.")

def verify_manifest(root):
    manifest=json.loads(Path(__file__).with_name("ollama-darwin-manifest.json").read_text())
    for name,entry in manifest.items():
        path=root/name
        if "link" in entry:
            if not path.is_symlink() or os.readlink(path)!=entry["link"]:
                raise ValueError("Private runtime link changed; no inference.")
        elif path.is_symlink() or not path.is_file() or archive_digest(path)!=entry["sha256"]:
            raise ValueError("Private runtime content changed; no inference.")
    # AppleDouble metadata is either consumed by macOS tar or retained as
    # a file; only expected directories and these metadata files may vary.
    for path in root.rglob("*"):
        if not path.is_dir() and str(path.relative_to(root)) not in manifest and not path.name.startswith("._"):
            raise ValueError("Unexpected private runtime file; no inference.")

def verify_binary(binary):
    if binary.is_symlink() or not binary.is_file() or not os.access(binary,os.X_OK):
        raise ValueError("Private Ollama runtime is incomplete.")
    subprocess.run(["/usr/bin/codesign","--verify","--strict",str(binary)],check=True,
                   stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=30)

def ensure(workspace, confirm, emit):
    if sys.platform!="darwin":
        raise ValueError("The guided runtime installer supports macOS only.")
    base=workspace.parent/"runtime"
    target=base/f"ollama-{VERSION}"
    binary=target/"ollama"
    if base.is_symlink() or target.is_symlink():
        raise ValueError("Unsafe private runtime directory.")
    if target.exists():
        if not target.is_dir() or target.stat().st_mode&0o077:
            raise ValueError("Private runtime directory permissions are unsafe.")
        verify_manifest(target)
        verify_binary(binary)
        return binary
    existing=shutil.which("ollama")
    if existing:
        return Path(existing)
    if shutil.disk_usage(workspace).free<2*1024**3:
        raise ValueError("Free at least 2 GB of storage for the private runtime before retrying.")
    if not confirm("Download the official pinned Ollama runtime (186 MB) into ZipBot's private folder? No account, card, or system installation."):
        raise ValueError("Runtime download cancelled.")
    base.mkdir(mode=0o700,exist_ok=True)
    if base.stat().st_mode&0o077:
        raise ValueError("Private runtime parent permissions are unsafe.")
    with tempfile.TemporaryDirectory(prefix=".ollama-",dir=base) as tmp:
        temp=Path(tmp)
        tar=temp/"runtime.tgz"
        download(tar,emit)
        # Digest is pinned to the official release; validate layout too.
        validate_members(tar)
        extracted=temp/"extracted"
        extracted.mkdir(mode=0o700)
        subprocess.run(["/usr/bin/tar","-xzf",str(tar),"-C",str(extracted)],check=True,
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=120)
        verify_manifest(extracted)
        verify_binary(extracted/"ollama")
        os.rename(extracted,target)
    emit("status",text="Private Ollama runtime verified. No system service was installed.")
    return binary

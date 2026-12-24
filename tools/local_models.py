"""Curated offline inference on the user's own machine, not a cloud VM."""
from __future__ import annotations
import contextlib
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import socket
import subprocess
import time
import urllib.error
import urllib.request
import re

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "src/shared/local-models.json"
CACHE = ".zipbot-models"
HOST = "127.0.0.1"
PORT = 11435
ORIGIN = f"http://{HOST}:{PORT}"
GIB = 1024**3
CONTEXT = 8192

def catalog():
    return json.loads(CATALOG.read_text(encoding="utf-8"))

def model_by_id(value):
    return next((entry for entry in catalog() if entry["id"] == value), None)

def command(args):
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=4,
                              check=True).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""

def read_int(path):
    try:
        value = int(Path(path).read_text().strip())
        return value if 0 <= value < 2**62 else None
    except (OSError, ValueError):
        return None

def memory(system):
    total = available = None
    if system == "Linux":
        try:
            fields = dict(re.findall(r"^(\w+):\s+(\d+)\s+kB", Path("/proc/meminfo").read_text(), re.M))
            total = int(fields["MemTotal"]) * 1024
            available = int(fields["MemAvailable"]) * 1024
        except (OSError, ValueError, KeyError):
            pass
        # A VM/container cap may be lower than the OS's reported memory.
        for limit, used in [
            ("/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory.current"),
            ("/sys/fs/cgroup/memory/memory.limit_in_bytes", "/sys/fs/cgroup/memory/memory.usage_in_bytes"),
        ]:
            cap, consumed = read_int(limit), read_int(used)
            if cap is not None and consumed is not None:
                total = min(total, cap) if total is not None else cap
                room = max(0, cap-consumed)
                available = min(available, room) if available is not None else room
    elif system == "Darwin":
        raw = command(["sysctl", "-n", "hw.memsize"])
        total = int(raw) if raw.isdecimal() else None
        output = command(["vm_stat"])
        match = re.search(r"page size of (\d+) bytes", output)
        nums = dict(re.findall(r"^Pages ([^:]+):\s+(\d+)\.", output, re.M))
        if match and "free" in nums:
            # Conservative reclaimable inactive and speculative pages, no wired/compressed.
            available = int(match.group(1)) * sum(int(nums.get(k, "0")) for k in ("free","inactive","speculative"))
    elif system == "Windows":
        raw = command(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                       "Get-CimInstance Win32_OperatingSystem | Select-Object TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress"])
        try:
            value = json.loads(raw)
            total, available = int(value["TotalVisibleMemorySize"])*1024, int(value["FreePhysicalMemory"])*1024
        except (ValueError, TypeError, KeyError):
            pass
    return total, min(total, available) if total is not None and available is not None else available

def gpu(system, arch):
    if system == "Darwin" and arch.lower() in ("arm64","aarch64"):
        return [{"name":"Apple Silicon (unified RAM)", "total":None, "available":None, "unified":True}]
    result = []
    raw = command(["nvidia-smi","--query-gpu=name,memory.total,memory.free","--format=csv,noheader,nounits"])
    for line in raw.splitlines():
        parts = line.rsplit(",",2)
        if len(parts) == 3:
            try:
                result.append({"name":parts[0].strip(), "total":int(parts[1])*1024**2,
                               "available":int(parts[2])*1024**2, "unified":False})
            except ValueError:
                pass
    if system == "Linux":
        # AMD's kernel exposes actual VRAM bytes on supported cards; no root or driver changes.
        for device in sorted(Path("/sys/class/drm").glob("card[0-9]*/device")):
            try:
                if (device/"vendor").read_text().strip() != "0x1002":
                    continue
            except OSError:
                continue
            capacity = read_int(device/"mem_info_vram_total")
            used = read_int(device/"mem_info_vram_used")
            if capacity and used is not None:
                result.append({"name":"AMD GPU ("+device.parent.name+")","total":capacity,
                               "available":max(0,capacity-used),"unified":False})
    return result

def cpu_name(system, arch):
    if system=="Linux":
        try:
            match=re.search(r"^model name\s*:\s*(.+)$",Path("/proc/cpuinfo").read_text(),re.M)
            if match:return match.group(1)
        except OSError:pass
    if system=="Darwin":
        return command(["sysctl","-n","machdep.cpu.brand_string"]) or arch
    if system=="Windows":
        return command(["powershell.exe","-NoProfile","-NonInteractive","-Command","(Get-CimInstance Win32_Processor | Select-Object -First 1).Name"]) or arch
    return platform.processor() or arch

def hardware(root=ROOT):
    system, arch = platform.system(), platform.machine()
    total, available = memory(system)
    return {"system":system,"arch":arch,"cores":os.cpu_count(),"cpu":cpu_name(system,arch),
            "ram":total,"available":available,"gpus":gpu(system,arch),
            "disk":shutil.disk_usage(root).free}

def fit(entry, hw, installed=False):
    if hw["disk"] < (GIB if installed else entry["downloadBytes"] + 2*GIB):
        return "disk"
    need = entry["minAvailableGiB"] * GIB
    ram, available = hw["ram"], hw["available"]
    # Discrete GPUs can fit the model if the host still has working RAM.
    discrete_fit = any((g.get("available") or 0) >= need and not g.get("unified") for g in hw["gpus"])
    if discrete_fit and (available or 0) >= 3*GIB:
        return "likely"
    if available is None or ram is None:
        return "unknown"
    if available >= need and ram >= entry["recommendedTotalGiB"]*GIB:
        return "likely"
    return "memory"

def gib(value):
    return "unknown" if value is None else f"{value/GIB:.1f} GiB"

def recommendation(entries, hw, installed=None):
    available=[i for i,e in enumerate(entries,1) if fit(e,hw,(installed or {}).get(e["id"])==e["digest"])=="likely"]
    if not available:return None
    # Prefer genuinely detected GPU memory or Apple unified memory. On CPU
    # or unknown-GPU hardware, a smaller responsive 4B model is a better starter.
    accelerated=[i for i in available if any((g.get("unified") or (g.get("available") or 0)>=entries[i-1]["minAvailableGiB"]*GIB) for g in hw["gpus"])]
    if accelerated:return accelerated[-1]
    modest=[i for i in available if ":4b-" in entries[i-1]["id"]]
    return modest[-1] if modest else available[0]

def report(hw, installed=None):
    print(f"Computer: {hw['system']} {hw['arch']} · {hw['cpu']} · {hw['cores'] or '?'} CPU cores")
    print(f"RAM: {gib(hw['available'])} available / {gib(hw['ram'])} total; storage: {gib(hw['disk'])} free.")
    if hw["gpus"]:
        for g in hw["gpus"]:
            print("GPU:",g["name"], "(unified memory)" if g.get("unified") else f"{gib(g['available'])} available VRAM")
    else:
        print("GPU memory not detected; recommendations use CPU/system RAM. That may be slow.")
    entries=catalog()
    recommended=recommendation(entries,hw,installed)
    for i,entry in enumerate(entries,1):
        cached = installed is not None and installed.get(entry["id"]) == entry["digest"]
        result = fit(entry,hw,cached)
        print(f"  {i}. {entry['name']} · {entry['downloadBytes']/1e9:.1f} GB · {result if result != 'likely' else 'likely fits'}" +
              (" · downloaded" if cached else "")+(" · recommended" if i==recommended else ""))
        print("     "+entry["description"]+f" ({entry['license']}; {entry['url']})")
    print("Fits are conservative estimates for an 8K context, not speed guarantees; GPU drivers/runtime can still be incompatible.")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("Local inference endpoint unexpectedly redirected.")

def request(path, data=None, timeout=5):
    if path not in ("/api/version","/api/tags","/api/show"):
        raise ValueError("Unknown local endpoint")
    # Fixed host, no system proxy or redirect. Never connect to a URL supplied by a user/model.
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    body=None if data is None else json.dumps(data).encode()
    req=urllib.request.Request(ORIGIN+path,data=body, headers={"Content-Type":"application/json"})
    with opener.open(req,timeout=timeout) as response:
        raw=response.read(4*1024*1024+1)
    if len(raw)>4*1024*1024:
        raise ValueError("Unexpectedly large local model metadata")
    return json.loads(raw)

def verify_registry(entry):
    # Fetch only the small official manifest before pulling GB of weights.
    # Existing cached models skip this entirely, so offline restart works.
    name,tag=entry["id"].split(":")
    url=f"https://registry.ollama.ai/v2/library/{name}/manifests/{tag}"
    opener=urllib.request.build_opener(NoRedirect())
    req=urllib.request.Request(url,headers={"User-Agent":"ZipBot-local-setup"})
    try:
        with opener.open(req,timeout=15) as response: raw=response.read(65537)
        if len(raw)>65536 or hashlib.sha256(raw).hexdigest()!=entry["digest"]:
            raise ValueError("Model manifest changed")
        manifest=json.loads(raw)
        size=manifest["config"]["size"]+sum(layer["size"] for layer in manifest["layers"])
        if size!=entry["downloadBytes"]:raise ValueError("Model size changed")
    except (OSError,ValueError,TypeError,KeyError,urllib.error.URLError) as exc:
        raise ValueError("Could not verify the reviewed Ollama model manifest and size. No download; retry later or update ZipBot.") from exc

def installed_models():
    values=request("/api/tags")["models"]
    return {m["name"]:str(m["digest"]).removeprefix("sha256:") for m in values if isinstance(m,dict) and "name" in m and "digest" in m}

def verified_model(entry):
    if installed_models().get(entry["id"]) != entry["digest"]:
        raise ValueError("The downloaded model differs from ZipBot's reviewed manifest. Stop; no inference or fallback. Update ZipBot for a reviewed catalog.")
    shown=request("/api/show", {"model":entry["id"]})
    if "tools" not in shown.get("capabilities",[]) or shown.get("remote_host") or shown.get("remote_model"):
        raise ValueError("The local model did not report tool support or is a remote model; no inference attempted.")

def daemon_env(root):
    # Ignore inherited Ollama configuration so the usual desktop daemon is not reused.
    # The third-party runtime must not inherit database, application, or API
    # credentials merely because they were in the caller's environment.
    allowed={"PATH","SYSTEMROOT","WINDIR","TEMP","TMP","TMPDIR","HOME","USERPROFILE",
             "LOCALAPPDATA","APPDATA","LANG","XDG_RUNTIME_DIR","XDG_CACHE_HOME",
             "CUDA_VISIBLE_DEVICES","HIP_VISIBLE_DEVICES","ROCR_VISIBLE_DEVICES","GGML_VK_VISIBLE_DEVICES","HTTPS_PROXY"}
    child={k:v for k,v in os.environ.items() if k.upper() in allowed or k.startswith("LC_")}
    if os.name=="posix":
        child["HOME"]=str(root/CACHE/"runtime-home")
        child.pop("XDG_CACHE_HOME",None)
    elif os.name=="nt":
        child["USERPROFILE"]=str(root/CACHE/"runtime-home")
    child.update({"OLLAMA_HOST":f"{HOST}:{PORT}","OLLAMA_MODELS":str(root/CACHE),
                  "OLLAMA_NO_CLOUD":"1","OLLAMA_CONTEXT_LENGTH":str(CONTEXT),
                  "OLLAMA_NUM_PARALLEL":"1","OLLAMA_MAX_LOADED_MODELS":"1",
                  "OLLAMA_MAX_QUEUE":"8","OLLAMA_KEEP_ALIVE":"2m","OLLAMA_KV_CACHE_DISK_SIZE":"0",
                  "NO_PROXY":f"{HOST},localhost"})
    return child

def start_daemon(root, binary):
    # Do not attach to another process, cloud-configured Ollama, or existing system service.
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as probe:
        if probe.connect_ex((HOST,PORT)) == 0:
            raise ValueError(f"ZipBot's private Ollama port {PORT} is already occupied; stop the earlier ZipBot setup and retry.")
    cache=root/CACHE
    if cache.is_symlink() or (cache.exists() and not cache.is_dir()):
        raise ValueError("Unsafe ZipBot model cache")
    cache.mkdir(mode=0o700,exist_ok=True)
    if os.name=="posix" and cache.stat().st_mode & 0o077:
        raise ValueError("Local model cache is not private; restrict this directory to your account.")
    home=cache/"runtime-home"
    if home.is_symlink() or (home.exists() and not home.is_dir()):
        raise ValueError("Unsafe local runtime directory")
    home.mkdir(mode=0o700,exist_ok=True)
    if os.name=="posix" and home.stat().st_mode & 0o077:
        raise ValueError("Local runtime directory is not private")
    env=daemon_env(root)
    process=subprocess.Popen([binary,"serve"],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            if process.poll() is not None:
                raise ValueError("Ollama stopped before becoming ready. Open the official Ollama app or update your runtime, then retry.")
            try:
                version=request("/api/version",timeout=1).get("version")
            except (OSError,ValueError,urllib.error.URLError):
                version=None
            if version and process.poll() is None:
                parsed=re.fullmatch(r"(\d+)\.(\d+)\.(\d+)",str(version))
                if not parsed or tuple(map(int,parsed.groups()))<(0,40,0):
                    raise ValueError("Update Ollama to a current stable version (0.40 or later) for the reviewed local models and cloud-disable support.")
                return process,env
            time.sleep(.5)
        raise ValueError("Ollama did not start on the private loopback port.")
    except BaseException:
        stop_daemon(process)
        raise

def stop_daemon(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=10)

@contextlib.contextmanager
def prepare(root, ask, confirm):
    hw=hardware(root)
    report(hw)
    binary=shutil.which("ollama")
    if not binary:
        raise ValueError("Install Ollama from https://ollama.com/download, then restart the terminal and rerun python setup.py --local-models. No account is required for local models.")
    if not confirm("Start ZipBot's private local model runtime (loopback only, cloud features disabled)?"):
        raise ValueError("Local AI setup cancelled")
    proc,env=start_daemon(root,binary)
    try:
        installed=installed_models()
        entries=catalog()
        recommended=recommendation(entries,hw,installed)
        report(hw,installed)
        if recommended is None:
            raise ValueError("No reviewed model fits this machine's measured memory/disk. Close other apps or free space and rerun. No download or cloud fallback.")
        default=str(recommended)
        raw=ask("Pick a model number (recommended "+default+")",default)
        if not raw.isdecimal() or not 1<=int(raw)<=len(entries):
            raise ValueError("Choose a listed model number")
        entry=entries[int(raw)-1]
        cached=installed.get(entry["id"])==entry["digest"]
        if not cached and entry["id"] in installed:
            raise ValueError("An existing model tag has an unexpected digest. Update ZipBot for a reviewed model; it won't overwrite your cache.")
        if fit(entry, hardware(root), cached)!="likely":
            raise ValueError("Selected model does not fit the measured memory/disk; no download")
        if not cached:
            if not confirm(f"Download {entry['name']} ({entry['downloadBytes']/1e9:.1f} GB) from Ollama? {entry['license']}. Ctrl-C cancels; rerun to retry."):
                raise ValueError("Model download cancelled")
            verify_registry(entry)
            # Official CLI displays transfer progress; never shell or arbitrary model/path.
            subprocess.run([binary,"pull",entry["id"]],env=env,check=True)
        verified_model(entry)
        print(f"{entry['name']} is downloaded and its pinned manifest/tool support are verified. Chat inference starts locally on request.")
        yield entry["id"]
    finally:
        stop_daemon(proc)

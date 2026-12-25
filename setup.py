#!/usr/bin/env python3
"""ZipBot's first-run wizard. No cloud action in --dry-run mode."""
import argparse
import errno
import getpass
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import re
import subprocess
import sys
from urllib.parse import urlparse
from tools import local_stack, local_models

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools/instabox"))
import setup as instabox_setup

def ask(message, default=""):
    value = input(message + (f" [{default}]" if default else "") + ": ").strip()
    return value or default

def confirm(message):
    return ask(message + " (type YES to continue)") == "YES"

def run(args, cwd=ROOT, capture=False, env=None):
    result = subprocess.run(args, cwd=cwd, check=True, text=True,
                            stdout=subprocess.PIPE if capture else None, env=env)
    return result.stdout.strip() if capture else None

def need(name, instruction):
    if not shutil.which(name):
        raise ValueError(f"Install {name}: {instruction}. Then rerun python setup.py")

def origin(value, local=False):
    if local and value == "http://localhost:3000":
        return value
    return instabox_setup.checked_origin(value)

def account(box):
    # Provider performs authentication and stores its own credentials.
    try:
        run([box, "whoami"])
    except subprocess.CalledProcessError:
        run([box, "login"])
        run([box, "whoami"])

def signup_file(directory):
    # Separate from the destination repo, so installer state and Git never contain this code.
    digest=hashlib.sha256(str(directory.resolve()).encode()).hexdigest()[:20]
    return ROOT / (".env.zipbot-signup-" + digest)

def cloud_signup(directory, completed):
    path=signup_file(directory)
    if not path.exists() and not path.is_symlink():
        if "env" in completed:
            return None, path
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as file:
            file.write(secrets.token_urlsafe(32)+"\n")
    value=local_stack.private_read(path).strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}",value):
        raise ValueError("Invalid private setup code file. Do not overwrite an existing project's code.")
    return value,path

def show_signup(code,path):
    if not code:
        print("New accounts are closed. Existing users can sign in. To enable new accounts configure a random private ZIPBOT_SIGNUP_CODE in your installation and restart/redeploy.")
        return
    print(f"Your private setup code is saved in {path}. Keep it secret.")
    if sys.stdout.isatty():
        print("Private setup code (enter this on Create account): " + code)

def cloud(directory, allow_paid_infra=False):
    need("pnpm", "https://pnpm.io/installation")
    need("node", "Node 26.15 or later: https://nodejs.org")
    need("gh", "https://cli.github.com")
    if not confirm("Create or resume your private Vercel project, GitHub repository and dedicated storage? " +
                   ("Advanced hosting: your selected plans and charges apply." if allow_paid_infra else
                    "Free setup only: no paid plan or checkout. If free storage is unavailable, choose Local or supply your own dedicated stores.")):
        return None
    run(["pnpm", "install", "--frozen-lockfile", "--ignore-scripts"])
    # Reuse the complete upstream installer and its non-secret state, account binding and pricing gates.
    state_path = directory / ".botstack/setup.json"
    state = {}
    if state_path.is_file():
        state = json.loads(state_path.read_text())
        ref = state.get("templateRef") or "main"
    else:
        # A Git checkout pins the code users downloaded. ZIP downloads use current main.
        try: ref = run(["git", "rev-parse", "HEAD"], capture=True) if (ROOT / ".git").exists() else "main"
        except (subprocess.CalledProcessError, FileNotFoundError): ref = "main"
    child_env = dict(os.environ)
    child_env.pop("ZIPBOT_SIGNUP_CODE",None)
    child_env["ZIPBOT_FREE_SETUP"]="0" if allow_paid_infra else "1"
    if not allow_paid_infra and not state.get("answers"):
        child_env["BOTSTACK_CHANNELS"]="" # Chat first, integrations optional.
        child_env["BOTSTACK_MEMORY"]="openclaw"
    code,code_path=cloud_signup(directory,state.get("completedSteps",[]))
    if code:
        child_env["ZIPBOT_SIGNUP_CODE"]=code
    # Persist only the non-secret selection; interrupted installs keep the intended provider.
    mode_path=code_path.with_name(code_path.name+"-mode")
    if mode_path.exists() or mode_path.is_symlink():
        model=local_stack.private_read(mode_path).strip()
    elif "keys" in state.get("completedSteps",[]):
        model="gateway" # Existing installations retain their provider.
    else:
        model=ask("AI: free (no card; connect your OpenRouter account after setup), gateway (existing Vercel AI), or byok (your Gateway key)", "free")
        if model not in ("free","gateway","byok"):
            raise ValueError("Choose free, gateway or byok")
        fd=os.open(mode_path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as file:file.write(model+"\n")
    if model not in ("free","gateway","byok"):
        raise ValueError("Invalid saved model choice")
    child_env["ZIPBOT_MODEL_MODE"]="openrouter_free" if model=="free" else "gateway"
    if model=="free":
        child_env.pop("AI_GATEWAY_API_KEY",None)
        child_env["BOTSTACK_DEFAULT_MODEL"]="openrouter/free"
    elif model=="byok" and "keys" not in state.get("completedSteps",[]):
        key=getpass.getpass("Vercel AI Gateway API key (masked): ").strip()
        if not key:raise ValueError("Missing AI Gateway key")
        child_env["AI_GATEWAY_API_KEY"]=key
    elif model=="gateway":
        child_env.pop("AI_GATEWAY_API_KEY",None)
    run(["pnpm", "--filter", "create-botstack", "exec", "node", "bin/create-botstack.ts",
         "--template", ref, "--dir", str(directory)], env=child_env)
    state = json.loads(state_path.read_text())
    if "deploy" not in state.get("completedSteps", []):
        raise ValueError("Deployment is not complete; rerun this wizard to resume")
    matches = [r for r in state.get("resources", []) if r["kind"] == "deployment"
               and r["status"] == "created" and r.get("url")]
    if len(matches) != 1:
        raise ValueError("Cannot establish the deployed URL; inspect your Vercel project")
    show_signup(code,code_path)
    return origin(matches[0]["url"])

def local_env(managed_urls=None, model_override=None):
    env = ROOT / ".env"
    if env.exists() or env.is_symlink():
        if env.is_symlink() or not env.is_file():
            raise ValueError("Unsafe .env")
        if os.name == "posix" and env.stat().st_mode & 0o077:
            raise ValueError("Existing .env is not private. Restrict it with chmod 600 .env and retry.")
        print("Existing .env retained. Verify dedicated database and Redis before continuing.")
        return
    model={"ollama_local":"local","openrouter_free":"free"}.get(model_override) or ask("AI: local (no account, download a model), free (no card, cloud OpenRouter), or byok (your own key)", "local")
    if model not in ("local","free","byok"):raise ValueError("Choose local, free or byok")
    values = {
        "DATABASE_URL": managed_urls[0] if managed_urls else getpass.getpass("Dedicated Postgres URL: "),
        "REDIS_URL": managed_urls[1] if managed_urls else getpass.getpass("Redis TCP URL: "),
        "COMPOSIO_API_KEY": "" if model=="local" else getpass.getpass("Composio key (optional; press Enter to skip apps): "),
        "ZIPBOT_MODEL_MODE": "ollama_local" if model=="local" else "openrouter_free" if model=="free" else "gateway",
        **({"AI_GATEWAY_API_KEY":getpass.getpass("Your Vercel AI Gateway API key: ")} if model=="byok" else {}),
        "BETTER_AUTH_SECRET": secrets.token_urlsafe(32),
        "ZIPBOT_SIGNUP_CODE": secrets.token_urlsafe(32),
        "BETTER_AUTH_URL": "http://localhost:3000"
    }
    if not values["COMPOSIO_API_KEY"]:
        del values["COMPOSIO_API_KEY"]
    for key, value in values.items():
        if not value or any(c in value for c in '\n\r"\\$'):
            raise ValueError(f"Missing or unsafe {key}; configure .env privately and retry")
    for key, schemes in [("DATABASE_URL", ("postgres", "postgresql")), ("REDIS_URL", ("redis", "rediss"))]:
        p = urlparse(values[key])
        if p.scheme not in schemes or not p.hostname:
            raise ValueError(f"Invalid {key}")
    fd = os.open(env, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as file:
        for k, v in values.items():
            file.write(f'{k}="{v}"\n')

def local_preflight():
    need("pnpm", "https://pnpm.io/installation")
    need("node", "Node 26.15 or later: https://nodejs.org")
    version=run(["node","--version"],capture=True)
    matched=re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)",version)
    if not matched or tuple(map(int,matched.groups())) < (26,15,0):
        raise ValueError("Node 26.15 or later is required. Install it at https://nodejs.org and restart this terminal.")
    pnpm_version=run(["pnpm","--version"],capture=True)
    if pnpm_version!="12.29.0":
        raise ValueError("Use the pinned pnpm 12.29.0 from https://pnpm.io/installation, then rerun setup.")
    # Better Auth and the local-model adapter intentionally use localhost:3000.
    # Next otherwise silently chooses another port if one is already occupied.
    ensure_web_port()

def ensure_web_port():
    # Ignore closed TCP sessions, never an active listener. Next still owns
    # the eventual exclusive bind; the desktop supervisor checks readiness.
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as probe:
        probe.settimeout(.5)
        if probe.connect_ex(("127.0.0.1",3000)) != errno.ECONNREFUSED:
            raise ValueError("Local ZipBot needs port 3000. Stop the existing local app before continuing; no migration attempted.")
    with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as probe:
        try:
            probe.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
            probe.bind(("127.0.0.1",3000))
        except OSError as exc:
            raise ValueError("Local ZipBot needs port 3000. Stop the existing local app before continuing; no migration attempted.") from exc

def local_runtime_env(managed_urls=None, model_override=None):
    # Prisma gives DATABASE_URL_UNPOOLED precedence and Next loads .env.local.
    # Do not let an ambient production URL or an unreviewed override redirect migrations.
    for name in (".env.local", ".env.development.local", ".env.development", ".env.production.local", ".env.production"):
        override=ROOT/name
        if override.exists() or override.is_symlink():
            raise ValueError(f"An existing {name} may override this install. Verify and consolidate its settings in the private .env before starting; no migration attempted.")
    private=local_stack.private_read(ROOT/".env")
    requested={}
    names={"DATABASE_URL","DATABASE_URL_UNPOOLED","REDIS_URL","BETTER_AUTH_URL","BETTER_AUTH_SECRET","AI_GATEWAY_API_KEY","COMPOSIO_API_KEY","ZIPBOT_SIGNUP_CODE","ZIPBOT_MODEL_MODE"}
    for line in private.splitlines():
        text=line.strip()
        if not text or text.startswith("#") or "=" not in text:continue
        name,value=text.split("=",1)
        if name not in names:continue
        if name in requested:raise ValueError(f"Duplicate {name}; verify .env before migration")
        if value.startswith('"') and value.endswith('"') or value.startswith("'") and value.endswith("'"):
            value=value[1:-1]
        if not value or "\x00" in value or "\n" in value:raise ValueError(f"Invalid {name}")
        requested[name]=value
    for name,schemes in (("DATABASE_URL",("postgres","postgresql")),("REDIS_URL",("redis","rediss"))):
        parsed=urlparse(requested.get(name,""))
        if parsed.scheme not in schemes or not parsed.hostname:raise ValueError(f"Missing or invalid {name} in private .env")
    if managed_urls:
        if (requested["DATABASE_URL"],requested["REDIS_URL"])!=managed_urls or requested.get("DATABASE_URL_UNPOOLED",managed_urls[0])!=managed_urls[0]:
            raise ValueError("Managed stores do not match the selected database; no migration attempted.")
        requested["DATABASE_URL_UNPOOLED"]=managed_urls[0]
    elif "DATABASE_URL_UNPOOLED" in requested:
        explicit=urlparse(requested["DATABASE_URL_UNPOOLED"])
        if explicit.scheme not in ("postgres","postgresql") or not explicit.hostname:raise ValueError("Invalid unpooled database URL")
        if requested["DATABASE_URL_UNPOOLED"]!=requested["DATABASE_URL"] and not confirm("Your private .env specifies a separate direct migration database. Confirm it belongs to this same dedicated ZipBot database"):
            raise ValueError("Migration cancelled")
    if model_override is not None:
        if model_override not in ("ollama_local","openrouter_free"):
            raise ValueError("Invalid runtime model override")
        requested["ZIPBOT_MODEL_MODE"]=model_override
    if requested.get("ZIPBOT_MODEL_MODE","gateway") not in ("gateway","openrouter_free","ollama_local"):
        raise ValueError("Invalid ZIPBOT_MODEL_MODE")
    if requested.get("ZIPBOT_MODEL_MODE")=="ollama_local":
        # Local inference must not silently store chats in a hosted database.
        for name in ("DATABASE_URL","DATABASE_URL_UNPOOLED","REDIS_URL"):
            if name in requested:
                value=requested[name]
                parsed=urlparse(value)
                if parsed.hostname not in ("localhost","127.0.0.1","::1") or any(c in value for c in "?#") or any(c.isspace() or ord(c)<32 for c in value):
                    raise ValueError("Local AI needs plain local Postgres and Redis URLs without query or fragment options. Choose Docker or your own loopback-only stores; no migration attempted.")
        requested.pop("AI_GATEWAY_API_KEY",None)
    if requested.get("ZIPBOT_MODEL_MODE") not in ("openrouter_free","ollama_local") and not requested.get("AI_GATEWAY_API_KEY"):
        raise ValueError("Local setup needs your private AI_GATEWAY_API_KEY in .env: https://vercel.com/ai-gateway")
    if len(requested.get("BETTER_AUTH_SECRET",""))<32:
        raise ValueError("Local .env needs a private BETTER_AUTH_SECRET of at least 32 characters")
    if requested.get("BETTER_AUTH_URL")!="http://localhost:3000":
        raise ValueError("Local .env must use BETTER_AUTH_URL=http://localhost:3000")
    child={k:v for k,v in os.environ.items() if k not in names and k not in {"VERCEL","NODE_ENV","ZIPBOT_LOCAL_MODEL","NODE_USE_ENV_PROXY"} and not k.startswith("VERCEL_")}
    if requested.get("ZIPBOT_MODEL_MODE")=="ollama_local":
        child={k:v for k,v in child.items() if k.lower() not in ("http_proxy","https_proxy","all_proxy","no_proxy")}
        child["NO_PROXY"]="127.0.0.1,localhost"
    child.update(requested)
    child["ZIPBOT_LOCAL_WEB_ONLY"]="1"
    return child

def local(model_override=None):
    local_preflight()
    if not confirm("Start ZipBot on this computer? The wizard will install locked dependencies and migrate only its selected database"):
        return
    stack_exists=(ROOT/local_stack.FILE).exists() or (ROOT/local_stack.FILE).is_symlink()
    existing_env=(ROOT/".env").exists() or (ROOT/".env").is_symlink()
    mode="docker" if stack_exists else "existing" if existing_env else ask("Local storage: docker (set up for me) or existing (my database and Redis)", "docker" if shutil.which("docker") else "existing")
    managed_urls=None
    if mode=="docker":
        need("docker","https://docs.docker.com/get-docker/ (install and start Docker with Compose)")
        local_stack.check_docker(run,ROOT)
        if not confirm("Start ZipBot's own local Postgres and Redis containers? Images will download once; data stays in dedicated volumes on this computer"):
            return
        values=local_stack.config(ROOT)
        managed_urls=local_stack.urls(values)
        local_env(managed_urls,model_override) if model_override else local_env(managed_urls)
        runtime=local_runtime_env(managed_urls,model_override)
        local_stack.start(ROOT,values,run)
    elif mode=="existing":
        local_env(model_override=model_override) if model_override else local_env()
        runtime=local_runtime_env(model_override=model_override)
    else:
        raise ValueError("Choose docker or existing")
    start_local_web(runtime)

def start_local_web(runtime, model_root=None):
    def start_web():
        # The local app needs no cloud provisioning CLI; do not install its
        # transitive build tooling on a user's local machine.
        run(["pnpm", "--filter", "botstack...", "--fail-if-no-match", "install", "--frozen-lockfile", "--ignore-scripts"])
        run(["pnpm", "--filter", "open-bot-avatar", "build"])
        run(["pnpm", "exec", "prisma", "generate"])
        run(["pnpm", "exec", "prisma", "migrate", "deploy"],env=runtime)
        show_signup(runtime.get("ZIPBOT_SIGNUP_CODE"),ROOT/".env")
        print("Local control plane: http://localhost:3000. Open it and create your account; click Start ZipBot. Optional worker: python setup.py --worker-only.")
        run(["pnpm", "dev", "--hostname", "127.0.0.1", "--port", "3000"], env=runtime)
    if runtime.get("ZIPBOT_MODEL_MODE")=="ollama_local":
        # The managed daemon lives only for the web session; never silently fall back.
        with local_models.prepare(model_root or ROOT, ask, confirm) as model:
            runtime["ZIPBOT_LOCAL_MODEL"]=model
            start_web()
    else:
        start_web()

def stop_local():
    path=ROOT/local_stack.FILE
    if not path.is_file() or path.is_symlink():
        raise ValueError("No local ZipBot managed stores found here")
    if not confirm("Stop this ZipBot's local containers? All stored data and credentials are retained"):
        return
    need("docker","https://docs.docker.com/get-docker/")
    local_stack.check_docker(run,ROOT)
    values=local_stack.config(ROOT)
    run(local_stack.command(ROOT,values,"stop"),cwd=ROOT,env=local_stack.child_env())

def pick_machine(default="NEW"):
    run(["instabox", "ls"])
    machine = ask("Existing dedicated Linux machine ID/name, or type NEW", default)
    if machine == "NEW":
        name = instabox_setup.checked_machine(ask("New machine name", "totalbot-office"))
        print("Review your workspace plan at https://instabox.sh/pricing. This may incur compute/storage charges.")
        if not confirm(f"Create dedicated Linux machine {name} in your personal workspace (idle pause enabled, no vault or org secrets)"):
            return None
        # Never retry ambiguous creation. List again on resume.
        raw = run(["instabox", "create", "--name", name, "--template", "agent-browser",
                   "--auto-suspend", "10m", "--secrets", "none", "--no-vault", "--json"], capture=True)
        created = json.loads(raw)
        machine = created.get("id", "")
        if not machine.startswith("m_"):
            raise ValueError("Machine not verified; list your machines before retrying")
    machine = instabox_setup.checked_machine(machine)
    run(["instabox", "get", machine])
    return machine

def worker(target, host, state_path=None):
    host = origin(host, local=(target == "local"))
    print(f"Open {host}/computer after signing in as the intended owner. Verify your deployment before entering any code.")
    mode = ask("Worker action: enroll, resume, replace or skip", "enroll")
    if mode == "skip": return
    if mode not in {"enroll", "resume", "replace"}: raise ValueError("Invalid worker action")
    if target == "instabox":
        if not host.startswith("https://"): raise ValueError("InstaBox requires a publicly reachable HTTPS control plane")
        need("instabox", "https://instabox.sh/docs/reference/cli (install official CLI)")
        print("InstaBox is optional. New Free accounts may require provider card verification; GPU machines are paid. Your own local computer needs neither.")
        account("instabox")
        saved = {}
        if state_path and state_path.is_file():
            saved = json.loads(state_path.read_text())
        machine = pick_machine(saved.get("machine", "NEW") if saved.get("origin") == host else "NEW")
        if machine is None: return
        if state_path:
            state_path.parent.mkdir(parents=True, exist_ok=True)
            state_path.write_text(json.dumps({"origin": host, "machine": machine}) + "\n")
        if not confirm(f"Install and run a 30-second worker window on {machine}? May wake it and incur compute charges"):
            return
        instabox_setup.install(machine, host, 30, True, mode != "resume", mode == "replace")
    elif target == "local":
        if os.name != "posix":
            raise ValueError("Local worker requires Linux (Windows: use WSL Linux); native Windows is not supported")
        home = Path.home() / ".totalbot"
        ident = hashlib.sha256(host.encode()).hexdigest()[:16]
        base, workspace = home / ("device-" + ident), home / ("workspace-" + ident)
        bootstrap = [sys.executable, str(ROOT / "tools/instabox/bootstrap.py"), "--origin", host,
                     "--base", str(base), "--workspace", str(workspace), "--seconds", "30"]
        if mode != "resume": bootstrap += ["--enroll"]
        if mode == "replace": bootstrap += ["--replace-device"]
        # The bootstrap imports the same worker from its own source tree.
        env = {**os.environ, "PYTHONPATH": str(ROOT / "tools/totalbot-spike")}
        subprocess.run(bootstrap, check=True, env=env)
    else:
        raise ValueError("Unknown worker target")
    print("Worker window returned. Confirm heartbeat in Computer; execute a harmless approved file job to verify end-to-end. No unattended wake is enabled.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--worker-only", action="store_true")
    local_options = parser.add_mutually_exclusive_group()
    local_options.add_argument("--scan-local-models", action="store_true", help="Read local hardware and show model recommendations; no writes/downloads")
    local_options.add_argument("--local-models", action="store_true", help="Start a local ZipBot session with a curated offline model")
    local_options.add_argument("--free-models", action="store_true", help="Start a local ZipBot session using OpenRouter instead of on-device inference")
    parser.add_argument("--allow-paid-infra", action="store_true",
                        help="Advanced only: allow existing paid hosting plans after explicit confirmation")
    parser.add_argument("--stop-local", action="store_true", help="Stop only this installation's local stores, without deleting data")
    parser.add_argument("--dir", type=Path, default=ROOT.parent / "totalbot-install")
    args = parser.parse_args()
    if args.scan_local_models:
        if args.worker_only or args.stop_local: raise ValueError("Choose one action")
        local_models.report(local_models.hardware(ROOT))
        return
    if args.dry_run:
        print("No calls or writes. Choose Vercel (GitHub + Vercel sign-in; installer creates project and stores) or local (automatic Docker Postgres/Redis or existing stores). Local setup supports curated on-device models without an account, or Free AI connects after setup; existing Gateway or BYOK is optional. Worker setup is optional; skip by default. Free hosted setup never opens paid checkout; existing or Local storage remains an alternative.")
        return
    if not sys.stdin.isatty():
        raise ValueError("Run setup in an interactive terminal; secret prompts must not be redirected")
    if args.local_models or args.free_models:
        if args.worker_only or args.stop_local or args.allow_paid_infra: raise ValueError("Choose one local setup action")
        local("ollama_local" if args.local_models else "openrouter_free")
        return
    if args.stop_local:
        if args.worker_only: raise ValueError("Choose one action")
        stop_local()
        return
    if args.worker_only:
        host = ask("Control plane origin", "http://localhost:3000")
    else:
        choice = ask("Control plane: vercel or local", "vercel")
        if choice == "local":
            local()
            return
        if choice != "vercel": raise ValueError("Choose vercel or local")
        host = cloud(args.dir.resolve(), allow_paid_infra=args.allow_paid_infra)
        if host is None: return
    target = ask("Optional computer: skip (start chatting), local (your own Linux compute), or instabox (provider costs may apply)", "skip")
    if target == "skip":
        print(f"Open {host}, create your private account and choose Quick Start. Connect a computer later if you want.")
        return
    if target not in {"local","instabox"}: raise ValueError("Choose skip, local or instabox")
    worker(target, host, None if args.worker_only else args.dir.resolve() / ".botstack/totalbot-worker.json")

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, KeyboardInterrupt) as exc:
        print("Setup stopped. Re-run to resume; inspect provider state before retrying uncertain resource creation.", file=sys.stderr)
        if isinstance(exc, ValueError): print(str(exc), file=sys.stderr)
        sys.exit(1)


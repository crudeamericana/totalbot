"""Fixed native-launcher protocol; no arbitrary commands, credentials or raw logs."""
import contextlib
import fcntl
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import setup as wizard
import ollama_runtime
import native_stores

class Cancelled(Exception):
    pass

@contextlib.contextmanager
def session_lock(root):
    path = root.parent/".session-lock"
    flags = os.O_WRONLY | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(path, flags, 0o600)
    try:
        if os.fstat(fd).st_mode & 0o077:
            raise ValueError("ZipBot's session lock is not private.")
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("Another ZipBot setup is active. Stop it before retrying.")
        yield
    finally:
        os.close(fd)

class Desktop:
    def __init__(self, emit, read):
        self.emit, self.read = emit, read
        self.models = []

    def prompt(self, message, options, default):
        self.emit("prompt", text=message, options=options, default=default)
        raw = self.read()
        if not raw or len(raw) > 512:
            raise Cancelled()
        try:
            answer = json.loads(raw)["answer"]
        except (ValueError, KeyError, TypeError):
            raise Cancelled()
        if not isinstance(answer, str) or answer not in [o["value"] for o in options]:
            raise Cancelled()
        return answer

    def confirm(self, message):
        answer = self.prompt(message, [{"value":"YES","label":"Continue"},{"value":"NO","label":"Cancel"}], "YES")
        if answer != "YES":
            raise Cancelled()
        if message.startswith("Download "):
            self.emit("status", text="Downloading and verifying your model. This can take a while.")
        return True

    def ask(self, message, default=""):
        if message.startswith("Local storage:"):
            if default != "docker":
                raise ValueError("Install and start Docker Desktop, then retry. ZipBot will create its own private stores.")
            return "docker"
        if message.startswith("Pick a model number"):
            return self.prompt("Choose a model for this Mac", self.models, default)
        raise ValueError("This setup choice needs the advanced command-line wizard.")

    def report(self, hw, installed=None):
        entries = wizard.local_models.catalog()
        self.models = []
        for i, entry in enumerate(entries, 1):
            cached = (installed or {}).get(entry["id"]) == entry["digest"]
            if wizard.local_models.fit(entry, hw, cached) == "likely":
                suffix = " · already downloaded" if cached else f" · {entry['downloadBytes']/1e9:.1f} GB download"
                self.models.append({"value":str(i), "label":entry["name"]+suffix})
        self.emit("status", text=f"Checked {hw['system']} hardware and available memory/storage.")

    def signup(self, code, path):
        # Sent solely through the anonymous launcher pipe; never raw logs or files.
        if code:
            self.emit("signup", code=code)

    def secret(self, message):
        if message.startswith("Composio key (optional;"):
            return ""
        raise ValueError("Native setup only uses its own local Docker stores. No secret was requested.")

    def run(self, args, cwd=ROOT, capture=False, env=None):
        if args[:2] == ["pnpm","dev"]:
            clean = dict(env or {})
            clean.pop("SKIP_ENV_VALIDATION", None)
            return self.web(args, cwd, clean)
        if not capture:
            stage = "Preparing local storage" if args[0] == "docker" else "Preparing ZipBot"
            if args[0] == "pnpm" and "install" in args: stage = "Installing verified locked dependencies"
            if "migrate" in args: stage = "Updating the private local database"
            self.emit("status", text=stage)
        proc = subprocess.Popen(args, cwd=cwd, env=env, text=True, start_new_session=True,
                                stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
        try:
            output, _ = proc.communicate()
            if proc.returncode:
                raise subprocess.CalledProcessError(proc.returncode, args)
            return output.strip() if capture else None
        finally:
            self.stop_process(proc)

    @staticmethod
    def stop_process(proc):
        if proc.poll() is not None:
            return
        with contextlib.suppress(ProcessLookupError):
            os.killpg(proc.pid, signal.SIGTERM)
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=5)

    def web(self, args, cwd, env):
        # Retest immediately before spawning, not merely before long downloads.
        wizard.ensure_web_port()
        self.emit("status", text="Starting your private ZipBot web app")
        proc = subprocess.Popen(args, cwd=cwd, env=env, start_new_session=True,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), wizard.local_models.NoRedirect())
        try:
            deadline = time.monotonic()+180
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    raise ValueError("ZipBot could not start. Check that port 3000 is free, then retry.")
                response_ready = False
                try:
                    with opener.open("http://127.0.0.1:3000/api/auth/get-session", timeout=2) as response:
                        if response.status == 200 and "application/json" in response.headers.get("Content-Type",""):
                            json.loads(response.read(65537))
                            response_ready = True
                except (OSError, ValueError, urllib.error.URLError):
                    pass
                if response_ready and proc.poll() is None:
                    self.emit("ready")
                    if proc.wait() != 0:
                        raise ValueError("ZipBot stopped unexpectedly. Retry to restart.")
                    return
                time.sleep(.5)
            raise ValueError("ZipBot did not become ready within three minutes. Retry after checking available memory.")
        finally:
            self.stop_process(proc)

    def execute(self, action):
        wizard.ask = self.ask
        wizard.confirm = self.confirm
        wizard.run = self.run
        wizard.show_signup = self.signup
        wizard.getpass.getpass = self.secret
        wizard.local_models.report = self.report
        legacy=(ROOT/wizard.local_stack.FILE).is_file()
        native=native_stores.exists(ROOT)
        if legacy and native:
            raise ValueError("Two storage identities detected. No database was changed.")
        if action == "stop":
            if legacy: wizard.stop_local()
            else: self.emit("status",text="Native stores stop automatically with ZipBot. Your data is retained.")
        elif action in ("local","free"):
            if (ROOT/".env").exists() and not legacy and not native:
                raise ValueError("Existing custom storage was detected. Use the advanced installer rather than changing it.")
            wizard.local_preflight()
            if legacy:
                # Preserve the original Docker volumes. Never create a separate
                # native database behind an existing user's settings.
                wizard.need("docker","https://docs.docker.com/get-docker/")
                wizard.local_stack.check_docker(self.run,ROOT)
                try:
                    self.run(["docker","info","--format","{{.ServerVersion}}"],capture=True,env=wizard.local_stack.child_env())
                except (OSError,subprocess.SubprocessError):
                    raise ValueError("This existing installation uses Docker. Open its local engine and retry; your history is retained.")
            else:
                native_runtime=native_stores.packaged_runtime()
            local_model_root=None
            if action == "local":
                local_model_root=ROOT if legacy else native_stores.model_root(ROOT)
                if not (local_model_root/wizard.local_models.CACHE).exists():
                    hw=wizard.local_models.hardware(local_model_root)
                    if wizard.local_models.recommendation(wizard.local_models.catalog(),hw) is None:
                        raise ValueError("No reviewed local model fits the measured memory and storage. Free resources or choose free cloud AI instead; no model was downloaded.")
                binary=ollama_runtime.ensure(ROOT,self.confirm,self.emit)
                os.environ["PATH"]=str(binary.parent)+os.pathsep+os.environ.get("PATH","")
            model="ollama_local" if action == "local" else "openrouter_free"
            if legacy:
                wizard.local(model)
            else:
                self.confirm("Start ZipBot with its own private local database and queue? Locked app dependencies may download once. No system service or account needed.")
                root,values=native_stores.prepare(ROOT)
                urls=wizard.local_stack.urls(values)
                wizard.local_env(urls,model)
                runtime=wizard.local_runtime_env(urls,model)
                self.emit("status",text="Starting your private local database and queue")
                with native_stores.running(root,native_runtime,values):
                    wizard.start_local_web(runtime,model_root=local_model_root)
        else:
            raise ValueError("Unknown desktop action")

def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("local","free","stop"):
        return 2
    # Isolate the event channel from every subprocess and raw diagnostic.
    with os.fdopen(os.dup(1),"w",encoding="utf-8",buffering=1) as events, open(os.devnull,"w") as null:
        os.dup2(null.fileno(),1)
        os.dup2(null.fileno(),2)
        def emit(kind, **content):
            events.write(json.dumps({"kind":kind, **content})+"\n")
            events.flush()
        desktop = Desktop(emit, lambda: sys.stdin.readline(513))
        try:
            with session_lock(ROOT):
                desktop.execute(sys.argv[1])
            emit("stopped")
            return 0
        except (Cancelled, KeyboardInterrupt):
            emit("stopped")
            return 0
        except ValueError as exc:
            emit("error", text=str(exc))
            return 1
        except (OSError, subprocess.SubprocessError):
            emit("error", text="Setup could not finish. Verify the listed prerequisites and restart ZipBot; existing data is retained.")
            return 1

if __name__ == "__main__":
    raise SystemExit(main())

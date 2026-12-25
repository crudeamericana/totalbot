"""Native protocol tests: no network, model download, or actual storage change."""
import importlib.util
import json
from pathlib import Path
import subprocess
import socket
import sys
import tempfile
import unittest
from unittest.mock import patch

source = Path(__file__).with_name("desktop.py")
spec = importlib.util.spec_from_file_location("zipbot_desktop_test",source)
desktop = importlib.util.module_from_spec(spec)
spec.loader.exec_module(desktop)

class DesktopTest(unittest.TestCase):
    def setUp(self):
        self.events=[]
        self.answer="YES"
        self.controller=desktop.Desktop(lambda kind,**data:self.events.append((kind,data)),lambda:json.dumps({"answer":self.answer}))

    def test_confirm_and_cancel(self):
        self.assertTrue(self.controller.confirm("Download reviewed model?"))
        self.assertEqual(self.events[0][0],"prompt")
        self.assertEqual(self.events[1][0],"status")
        self.answer="NO"
        with self.assertRaises(desktop.Cancelled):
            self.controller.confirm("Start?")
        self.answer="arbitrary command"
        with self.assertRaises(desktop.Cancelled):
            self.controller.confirm("Start?")

    def test_only_local_docker_and_reviewed_models(self):
        self.assertEqual(self.controller.ask("Local storage: docker or existing","docker"),"docker")
        with self.assertRaises(ValueError):
            self.controller.ask("Local storage: docker or existing","existing")
        self.controller.models=[{"value":"1","label":"Reviewed"}]
        self.answer="1"
        self.assertEqual(self.controller.ask("Pick a model number","1"),"1")
        self.answer="2"
        with self.assertRaises(desktop.Cancelled):
            self.controller.ask("Pick a model number","1")

    def test_only_optional_composio_secret_can_be_skipped(self):
        self.assertEqual(self.controller.secret("Composio key (optional; press Enter to skip apps): "),"")
        with self.assertRaises(ValueError):
            self.controller.secret("Production database key")

    def test_signup_code_uses_private_event_only(self):
        self.controller.signup("fixture-code",None)
        self.assertEqual(self.events,[("signup",{"code":"fixture-code"})])

    def test_dispatch_reuses_existing_wizard_no_remote_custom_database(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(desktop,"ROOT",Path(tmp)), patch.object(desktop.wizard,"local") as local, patch.object(desktop.wizard,"local_preflight"), patch.object(desktop.wizard,"need"), patch.object(desktop.wizard.local_stack,"check_docker"), patch.object(self.controller,"run"), patch.object(desktop.wizard.local_models,"hardware"), patch.object(desktop.wizard.local_models,"recommendation",return_value=1), patch.object(desktop.ollama_runtime,"ensure",return_value=Path("/fixture/ollama")), patch.dict(desktop.os.environ,{},clear=False):
            (Path(tmp)/desktop.wizard.local_stack.FILE).write_text("fixture")
            self.controller.execute("local")
            local.assert_called_once_with("ollama_local")
            (Path(tmp)/desktop.wizard.local_stack.FILE).unlink()
            (Path(tmp)/".env").write_text("fixture")
            with self.assertRaises(ValueError):
                self.controller.execute("free")
            self.assertEqual(local.call_count,1)

    def test_native_default_never_checks_docker(self):
        with tempfile.TemporaryDirectory() as tmp:
            workspace=Path(tmp)/"workspace";workspace.mkdir()
            values={"fixture":"value"}
            urls=("postgres://fixture@127.0.0.1/db","redis://127.0.0.1:1")
            with patch.object(desktop,"ROOT",workspace), patch.object(desktop.wizard,"local_preflight"), patch.object(desktop.wizard,"need") as need, patch.object(desktop.native_stores,"packaged_runtime",return_value=Path("/fixture/runtime")), patch.object(desktop.native_stores,"prepare",return_value=(workspace.parent/"native-store",values)), patch.object(desktop.wizard.local_stack,"urls",return_value=urls), patch.object(desktop.native_stores,"running"), patch.object(desktop.wizard,"local_env") as env, patch.object(desktop.wizard,"local_runtime_env",return_value={"ZIPBOT_MODEL_MODE":"openrouter_free"}), patch.object(desktop.wizard,"start_local_web") as web:
                self.controller.execute("free")
                need.assert_not_called()
                env.assert_called_once_with(urls,"openrouter_free")
                web.assert_called_once()

    def test_session_lock_excludes_second_native_start(self):
        with tempfile.TemporaryDirectory() as tmp:
            workspace=Path(tmp)/"workspace"
            workspace.mkdir()
            with desktop.session_lock(workspace):
                with self.assertRaisesRegex(ValueError,"Another ZipBot"):
                    with desktop.session_lock(workspace):
                        pass
            with desktop.session_lock(workspace):
                pass

    def test_real_child_process_group_stopped(self):
        proc=subprocess.Popen([sys.executable,"-c","import time; time.sleep(60)"],start_new_session=True)
        try:
            self.controller.stop_process(proc)
            self.assertIsNotNone(proc.poll())
        finally:
            if proc.poll() is None:
                proc.kill(); proc.wait()

    def test_readiness_requires_real_loopback_response_and_child_exit(self):
        with socket.socket() as probe:
            try: probe.bind(("127.0.0.1",3000))
            except OSError: self.skipTest("fixture port unavailable")
        program = """
from http.server import BaseHTTPRequestHandler, HTTPServer
import time
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        ready=self.path == '/api/auth/get-session'
        self.send_response(200 if ready else 404)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(b'null')
        if ready:self.server.ready=True
server=HTTPServer(('127.0.0.1',3000), Handler)
server.ready=False
server.timeout=1
deadline=time.monotonic()+30
while not server.ready and time.monotonic()<deadline:
    server.handle_request()
if not server.ready:raise SystemExit(1)
time.sleep(0.5)
server.server_close()
"""
        self.controller.web([sys.executable,"-c",program],desktop.ROOT,None)
        self.controller.web([sys.executable,"-c",program],desktop.ROOT,None)
        self.assertEqual(self.events.count(("ready",{})),2)

    def test_actual_child_capture_and_no_raw_log_event(self):
        value=self.controller.run([sys.executable,"-c","print('synthetic-output')"],capture=True)
        self.assertEqual(value,"synthetic-output")
        self.assertEqual(self.events,[])
        self.controller.run([sys.executable,"-c","print('synthetic-secret')"])
        self.assertNotIn("synthetic-secret",str(self.events))

if __name__ == "__main__":
    unittest.main()

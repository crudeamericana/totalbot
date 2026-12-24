import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("wizard", Path(__file__).resolve().parents[2] / "setup.py")
wizard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wizard)

class Onboarding(unittest.TestCase):
    def test_dry_run_has_no_external_actions(self):
        with patch("sys.argv", ["setup.py", "--dry-run"]), patch.object(wizard, "run") as run, patch.object(wizard, "cloud") as cloud:
            wizard.main()
        run.assert_not_called()
        cloud.assert_not_called()

    def test_cloud_creates_via_retained_installer_and_resumes(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard, "signup_file", side_effect=lambda directory: directory / ".env.signup.fixture"), patch.object(wizard, "need"), patch.object(wizard, "confirm", return_value=True), patch.object(wizard, "ask", return_value="gateway"):
            target = Path(tmp)
            calls = []
            def run(args, **kw):
                calls.append(args)
                if "rev-parse" in args: return "abc123"
                if "bin/create-botstack.ts" in args:
                    state = target / ".botstack/setup.json"
                    state.parent.mkdir(exist_ok=True)
                    state.write_text(json.dumps({"templateRef":"abc123","completedSteps":["deploy"],"resources":[{"kind":"deployment","status":"created","url":"https://office.vercel.app"}]}))
            with patch.object(wizard, "run", side_effect=run):
                self.assertEqual(wizard.cloud(target), "https://office.vercel.app")
                self.assertEqual(wizard.cloud(target), "https://office.vercel.app")
            installs = [c for c in calls if "bin/create-botstack.ts" in c]
            self.assertEqual(len(installs), 2)
            self.assertIn("abc123", installs[1])
            self.assertNotIn("--yes", installs[0])

    def test_private_signup_code_is_stable_and_resume_never_overwrites(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)):
            target=Path(tmp)/"target"
            code,path=wizard.cloud_signup(target,[])
            self.assertEqual(len(code),43)
            self.assertEqual(path.stat().st_mode & 0o777,0o600)
            self.assertEqual(wizard.cloud_signup(target,["env"]),(code,path))
            path.unlink()
            self.assertEqual(wizard.cloud_signup(target,["env"]),(None,path))
            self.assertFalse(path.exists())

    def test_cloud_free_default_passes_no_gateway_key(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"signup_file",side_effect=lambda directory: directory/".env.fixture"), patch.object(wizard,"need"),patch.object(wizard,"confirm",return_value=True),patch.object(wizard,"ask",return_value="free"),patch.dict(os.environ,{"AI_GATEWAY_API_KEY":"old-fixture"}):
            target=Path(tmp)
            def run(args,**kw):
                if "rev-parse" in args:return "abc123"
                if "bin/create-botstack.ts" in args:
                    self.assertEqual(kw["env"]["ZIPBOT_MODEL_MODE"],"openrouter_free")
                    self.assertEqual(kw["env"]["BOTSTACK_DEFAULT_MODEL"],"openrouter/free")
                    self.assertEqual(kw["env"]["ZIPBOT_FREE_SETUP"],"1")
                    self.assertEqual(kw["env"]["BOTSTACK_CHANNELS"],"")
                    self.assertNotIn("AI_GATEWAY_API_KEY",kw["env"])
                    state=target/".botstack/setup.json"
                    state.parent.mkdir(exist_ok=True)
                    state.write_text(json.dumps({"templateRef":"abc123","completedSteps":["env","keys","deploy"],"resources":[{"kind":"deployment","status":"created","url":"https://office.vercel.app"}]}))
            with patch.object(wizard,"run",side_effect=run):
                self.assertEqual(wizard.cloud(target),"https://office.vercel.app")
                self.assertEqual(wizard.cloud(target),"https://office.vercel.app")

    def test_web_first_setup_skips_optional_computer_without_provider_login(self):
        with patch.object(wizard.sys, "argv", ["setup.py"]), patch.object(wizard.sys.stdin,"isatty",return_value=True), patch.object(wizard, "ask",side_effect=["vercel","skip"]), patch.object(wizard, "cloud",return_value="https://office.vercel.app") as cloud, patch.object(wizard,"worker") as worker:
            wizard.main()
            worker.assert_not_called()
            self.assertFalse(cloud.call_args.kwargs["allow_paid_infra"])

    def test_declining_cloud_never_runs_commands(self):
        with patch.object(wizard, "need"), patch.object(wizard, "confirm", return_value=False), patch.object(wizard, "run") as run:
            self.assertIsNone(wizard.cloud(Path("/unused")))
        run.assert_not_called()

    def test_incomplete_deployment_stops(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard, "signup_file", side_effect=lambda directory: directory / ".env.signup.fixture"), patch.object(wizard, "need"), patch.object(wizard, "confirm", return_value=True), patch.object(wizard, "run"), patch.object(wizard, "ask", return_value="gateway"):
            target = Path(tmp)
            state = target / ".botstack/setup.json"
            state.parent.mkdir()
            state.write_text('{"completedSteps":[]}')
            with self.assertRaisesRegex(ValueError, "not complete"):
                wizard.cloud(target)

    def test_login_uses_provider_flow(self):
        with patch.object(wizard, "run", side_effect=[subprocess.CalledProcessError(1, "whoami"), None, None]) as run:
            wizard.account("instabox")
        self.assertEqual([c.args[0] for c in run.call_args_list], [["instabox","whoami"],["instabox","login"],["instabox","whoami"]])

    def test_new_machine_requires_confirmation(self):
        with patch.object(wizard, "ask", side_effect=["NEW","office"]), patch.object(wizard, "confirm", return_value=False), patch.object(wizard, "run") as run:
            self.assertIsNone(wizard.pick_machine())
        run.assert_called_once_with(["instabox","ls"])

    def test_new_machine_has_no_secret_delivery(self):
        with patch.object(wizard, "ask", side_effect=["NEW","office"]), patch.object(wizard, "confirm", return_value=True), patch.object(wizard, "run", side_effect=[None,'{"id":"m_123"}',None]) as run:
            self.assertEqual(wizard.pick_machine(), "m_123")
        create = run.call_args_list[1].args[0]
        self.assertIn("--no-vault", create)
        self.assertIn("--secrets", create)
        self.assertIn("none", create)

    def test_existing_machine_never_creates(self):
        with patch.object(wizard, "ask", return_value="m_456"), patch.object(wizard, "run") as run:
            self.assertEqual(wizard.pick_machine(), "m_456")
        self.assertEqual([c.args[0] for c in run.call_args_list], [["instabox","ls"],["instabox","get","m_456"]])

    def test_local_worker_skips_instabox(self):
        with patch.object(wizard, "ask", return_value="enroll"), patch.object(wizard, "account") as account, patch.object(wizard.subprocess, "run") as run, patch.object(wizard.os, "name", "posix"):
            wizard.worker("local","http://localhost:3000")
        account.assert_not_called()
        self.assertIn("--enroll", run.call_args.args[0])
        self.assertIn("http://localhost:3000", run.call_args.args[0])

    def test_cloud_worker_cannot_use_local_control_plane(self):
        with self.assertRaises(ValueError):
            wizard.worker("instabox","http://localhost:3000")

    def test_gateway_byok_is_child_env_only(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"signup_file", side_effect=lambda directory: directory / ".env.signup.fixture"), patch.object(wizard,"need"), patch.object(wizard,"confirm",return_value=True), patch.object(wizard,"ask",return_value="byok"), patch.object(wizard.getpass,"getpass",return_value="fixture-key"):
            target=Path(tmp)
            def run(args, **kw):
                if "rev-parse" in args: return "abc123"
                if "bin/create-botstack.ts" in args:
                    self.assertNotIn("fixture-key",args)
                    self.assertEqual(kw["env"]["AI_GATEWAY_API_KEY"],"fixture-key")
                    state=target/".botstack/setup.json"
                    state.parent.mkdir(exist_ok=True)
                    state.write_text(json.dumps({"templateRef":"abc123","completedSteps":["keys","deploy"],"resources":[{"kind":"deployment","status":"created","url":"https://office.vercel.app"}]}))
            with patch.object(wizard,"run",side_effect=run):
                self.assertEqual(wizard.cloud(target),"https://office.vercel.app")
            self.assertNotIn("fixture-key",(target/".botstack/setup.json").read_text())

    def test_local_secret_file_is_private_and_never_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)), patch.object(wizard,"ask",return_value="byok"), patch.object(wizard.getpass,"getpass",side_effect=["postgres://user:fixture@localhost:5432/test","redis://localhost:6379","fixture-composio","fixture-gateway"]) as prompt:
            wizard.local_env()
            path=Path(tmp)/".env"
            original=path.read_text()
            self.assertIn('AI_GATEWAY_API_KEY="fixture-gateway"',original)
            self.assertRegex(original,r'ZIPBOT_SIGNUP_CODE="[A-Za-z0-9_-]{43}"')
            self.assertEqual(path.stat().st_mode & 0o777,0o600)
            wizard.local_env()
            self.assertEqual(prompt.call_count,4)
            self.assertEqual(path.read_text(),original)
            path.chmod(0o644)
            with self.assertRaisesRegex(ValueError,"not private"):
                wizard.local_env()

    def test_no_card_local_setup_needs_no_model_key(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)), patch.object(wizard,"ask",return_value="free"), patch.object(wizard.getpass,"getpass",side_effect=["postgres://user:fixture@localhost:5432/test","redis://localhost:6379",""]):
            wizard.local_env()
            data=(Path(tmp)/".env").read_text()
            self.assertIn('ZIPBOT_MODEL_MODE="openrouter_free"',data)
            self.assertNotIn("AI_GATEWAY_API_KEY",data)
            self.assertEqual(wizard.local_runtime_env()["ZIPBOT_MODEL_MODE"],"openrouter_free")

    def test_local_chat_skips_optional_composio_key(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)), patch.object(wizard,"ask",return_value="byok"), patch.object(wizard.getpass,"getpass",side_effect=["postgres://user:fixture@localhost:5432/test","redis://localhost:6379","","fixture-gateway"]):
            wizard.local_env()
            contents=(Path(tmp)/".env").read_text()
            self.assertNotIn("COMPOSIO_API_KEY",contents)
            self.assertIn('AI_GATEWAY_API_KEY="fixture-gateway"',contents)

    def test_interrupted_keys_step_can_choose_again(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"signup_file", side_effect=lambda directory: directory / ".env.signup.fixture"), patch.object(wizard,"need"), patch.object(wizard,"confirm",return_value=True), patch.object(wizard,"ask",return_value="gateway") as ask, patch.object(wizard,"run"):
            target=Path(tmp)
            state=target/".botstack/setup.json"
            state.parent.mkdir()
            state.write_text('{"templateRef":"abc123","completedSteps":[]}')
            with self.assertRaisesRegex(ValueError,"not complete"):
                wizard.cloud(target)
            ask.assert_called_once()

if __name__ == "__main__": unittest.main()

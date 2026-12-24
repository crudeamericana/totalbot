import importlib.util
import json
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
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard, "need"), patch.object(wizard, "confirm", return_value=True), patch.object(wizard, "ask", return_value="gateway"):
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

    def test_declining_cloud_never_runs_commands(self):
        with patch.object(wizard, "need"), patch.object(wizard, "confirm", return_value=False), patch.object(wizard, "run") as run:
            self.assertIsNone(wizard.cloud(Path("/unused")))
        run.assert_not_called()

    def test_incomplete_deployment_stops(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard, "need"), patch.object(wizard, "confirm", return_value=True), patch.object(wizard, "run"):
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

if __name__ == "__main__": unittest.main()

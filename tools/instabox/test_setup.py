import contextlib,io,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"totalbot-spike"))
import setup
import bootstrap
class SetupTests(unittest.TestCase):
    def test_dry_run_never_calls_provider(self):
        with patch("setup.subprocess.run") as run,contextlib.redirect_stdout(io.StringIO()) as out:
            setup.install("office-a","https://example.test",30,enroll=True)
        run.assert_not_called()
        self.assertIn("DRY RUN",out.getvalue())
        self.assertIn("--enroll",out.getvalue())
    def test_credentials_only_on_stdin_to_existing_machine(self):
        with patch("setup.getpass.getpass",return_value="A"*43),patch("setup.subprocess.run") as run:
            setup.install("office-a","https://example.test",30,apply=True,enroll=True)
        calls=run.call_args_list
        self.assertEqual(len(calls),5)
        for c in calls:
            self.assertNotIn("A"*43,str(c.args))
            self.assertNotIn("create",c.args[0])
        self.assertEqual(calls[-1].kwargs["input"],b"A"*43+b"\n")
    def test_rejects_bad_origin_or_machine(self):
        for name,origin in [("--bad","https://example.test"),("ok","http://example.test"),("ok","https://x.test/path")]:
            with self.assertRaises(ValueError):setup.commands(name,origin,30)
    def test_worker_credential_outside_workspace(self):
        with tempfile.TemporaryDirectory() as parent:
            base=Path(parent)/"private";scope=Path(parent)/"files"
            with patch("bootstrap.call",return_value={"device":"B"*43}):
                bootstrap.enroll("https://example.test",base,scope,"A"*43)
            device,root=bootstrap.device_credential(base,scope)
            self.assertEqual(device,"B"*43)
            self.assertEqual(root,scope.resolve())
            self.assertEqual((base/"device").stat().st_mode&0o777,0o600)
            with self.assertRaises(ValueError):bootstrap.enroll("https://example.test",base,scope,"C"*43)
            with self.assertRaises(ValueError):bootstrap.ensure_scope(scope,scope/"nested")
            with patch("bootstrap.call",return_value={"device":"C"*43}):
                bootstrap.enroll("https://example.test",base,scope,"A"*43,replace=True)
            self.assertEqual(bootstrap.device_credential(base,scope)[0],"C"*43)
            self.assertEqual((base/"device").stat().st_mode&0o777,0o600)
if __name__=="__main__":unittest.main()

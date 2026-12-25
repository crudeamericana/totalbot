"""Portable tests of the exact bundled shell launcher; no model or network calls."""
import hashlib
import io
import os
import sys
from pathlib import Path
import plistlib
import shutil
import subprocess
import tarfile
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent


class MacPackage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="zipbot package ")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.home = self.root / "User Home"
        self.home.mkdir()
        self.resources = self.root / "ZipBot.app" / "Contents" / "Resources"
        self.resources.mkdir(parents=True)
        arch="arm64" if os.uname().machine=="arm64" else "x64"
        python=self.resources/"runtime"/arch/"native"/"python"/"bin"
        python.mkdir(parents=True)
        # Fixture shim executes the test interpreter, not a production runtime.
        (python/"python3").write_text("#!/bin/bash\nexec "+__import__("shlex").quote(sys.executable)+' "$@"\n')
        (python/"python3").chmod(0o755)
        for name in ("Start", "Free", "Stop", "Update"):
            shutil.copy2(ROOT / "launch.command", self.resources / (name + ".command"))
        self.version = "a" * 40
        (self.resources / "source-commit").write_text(self.version + "\n")
        self.archive = self.resources / "source.tar.gz"
        with tarfile.open(self.archive, "w:gz") as tar:
            for name, data in (("setup.py", b"import sys; print(sys.argv[1])"), ("pnpm-lock.yaml", b"fixture"), ("packaging/macos/desktop.py", b"import sys; print(sys.argv[1])")):
                item = tarfile.TarInfo(name)
                item.size = len(data)
                tar.addfile(item, io.BytesIO(data))
        (self.resources / "source.sha256").write_text(
            hashlib.sha256(self.archive.read_bytes()).hexdigest() + "  source.tar.gz\n"
        )
        self.base = self.home / "Library" / "Application Support" / "ZipBot"
        self.workspace = self.base / "workspace"

    def run_launcher(self, name="Start", prepare=True):
        return subprocess.run(
            ["/bin/bash", str(self.resources / (name + ".command"))] + (["--prepare-only"] if prepare else []),
            env={**os.environ, "HOME": str(self.home)},
            capture_output=True, text=True, timeout=10,
        )

    def test_fresh_and_repeat_preserve_local_data(self):
        self.assertEqual(self.run_launcher().returncode, 0)
        self.assertEqual((self.workspace / ".zipbot-package-source").read_text().strip(), self.version)
        secret = self.workspace / ".env"
        secret.write_text("private-fixture")
        secret.chmod(0o600)
        self.assertEqual(self.run_launcher("Free").returncode, 0)
        self.assertEqual(self.run_launcher("Stop").returncode, 0)
        self.assertEqual(secret.read_text(), "private-fixture")
        self.assertEqual(self.base.stat().st_mode & 0o777, 0o700)
        self.assertFalse((self.base / ".prepare-lock").exists())

    def test_real_launcher_arguments_are_fixed_to_existing_wizard(self):
        for name, argument in (("Start", "--local-models"), ("Free", "--free-models"), ("Stop", "--stop-local")):
            result = self.run_launcher(name, prepare=False)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.splitlines()[-1], argument)

    def test_native_shell_dispatches_fixed_python_modes(self):
        for name, mode in (("Start","local"),("Free","free"),("Stop","stop")):
            result = subprocess.run(
                ["/bin/bash",str(self.resources/(name+".command")),"--desktop"],
                env={**os.environ,"HOME":str(self.home)},capture_output=True,text=True,timeout=10)
            self.assertEqual(result.returncode,0,result.stderr)
            self.assertEqual(result.stdout.strip(),mode)

    def test_new_version_and_unrecognized_workspace_fail_closed(self):
        self.assertEqual(self.run_launcher().returncode, 0)
        secret = self.workspace / ".env"
        secret.write_text("fixture")
        (self.resources / "source-commit").write_text("b" * 40 + "\n")
        self.assertNotEqual(self.run_launcher().returncode, 0)
        self.assertEqual(secret.read_text(), "fixture")
        (self.workspace / ".zipbot-package-source").unlink()
        self.assertNotEqual(self.run_launcher().returncode, 0)

    def test_checksum_failure_precedes_writes(self):
        self.archive.write_bytes(b"corrupt")
        self.assertNotEqual(self.run_launcher().returncode, 0)
        self.assertFalse(self.workspace.exists())

    def test_stop_does_not_create_new_install(self):
        self.assertNotEqual(self.run_launcher("Stop").returncode, 0)
        self.assertFalse(self.workspace.exists())

    def test_symlink_and_lock_fail_closed(self):
        self.base.mkdir(parents=True)
        sentinel = self.root / "unrelated"
        sentinel.mkdir()
        self.workspace.symlink_to(sentinel, target_is_directory=True)
        self.assertNotEqual(self.run_launcher().returncode, 0)
        self.assertEqual(list(sentinel.iterdir()), [])
        self.workspace.unlink()
        (self.base / ".prepare-lock").mkdir()
        self.assertNotEqual(self.run_launcher().returncode, 0)
        self.assertFalse(self.workspace.exists())

    def test_bundle_metadata_and_shell_syntax(self):
        plist = plistlib.loads((ROOT / "Info.plist").read_bytes())
        self.assertEqual(plist["CFBundleExecutable"], "ZipBot")
        self.assertEqual(plist["LSMinimumSystemVersion"], "14.0")
        for f in ("launch.command", "build.sh"):
            subprocess.run(["/bin/bash", "-n", str(ROOT / f)], check=True)

    @unittest.skipIf(os.uname().sysname == "Darwin", "Linux fail-closed check only")
    def test_build_refuses_non_mac_host(self):
        result = subprocess.run(
            ["/bin/bash", str(ROOT / "build.sh"), str(self.root / "ZipBot.dmg")],
            capture_output=True, text=True, timeout=10,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("macOS build machine", result.stderr)
        self.assertFalse((self.root / "ZipBot.dmg").exists())


if __name__ == "__main__":
    unittest.main()

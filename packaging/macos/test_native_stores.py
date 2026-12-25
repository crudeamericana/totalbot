"""Portable denial and state tests; separate real Mac test starts actual stores."""
import os
from pathlib import Path
import socket
import tempfile
import unittest
from unittest.mock import patch

import native_stores as native

class NativeTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.workspace=Path(self.temp.name)/"workspace"
        self.workspace.mkdir(mode=0o700)

    def test_identity_outside_workspace_and_retained(self):
        root,values=native.prepare(self.workspace)
        self.assertEqual(root,self.workspace.parent/"native-store")
        self.assertEqual(native.prepare(self.workspace),(root,values))
        self.assertEqual(root.stat().st_mode&0o777,0o700)
        config=native.valkey_config(root,values)
        self.assertEqual(config.stat().st_mode&0o777,0o600)
        self.assertIn("bind 127.0.0.1",config.read_text())
        self.assertIn("appendonly yes",config.read_text())
        config.write_text("changed")
        with self.assertRaisesRegex(ValueError,"configuration changed"):
            native.valkey_config(root,values)

    def test_new_native_model_cache_is_outside_source_workspace(self):
        root=native.model_root(self.workspace)
        self.assertEqual(root,self.workspace.parent/"model-runtime")
        self.assertEqual(native.model_root(self.workspace),root)
        (self.workspace/".zipbot-models").mkdir(mode=0o700)
        with self.assertRaisesRegex(ValueError,"Two local model caches"):
            native.model_root(self.workspace)

    def test_existing_env_without_identity_refused(self):
        (self.workspace/".env").write_text("private fixture")
        with self.assertRaisesRegex(ValueError,"no matching native store"):
            native.prepare(self.workspace)
        self.assertFalse(native.exists(self.workspace))

    def test_lost_identity_never_recreated(self):
        root,values=native.prepare(self.workspace)
        (root/"pgdata").mkdir()
        (root/native.local_stack.FILE).unlink()
        with self.assertRaisesRegex(ValueError,"identity is missing"):
            native.prepare(self.workspace)

    def test_previously_initialized_missing_history_never_recreated(self):
        root,values=native.prepare(self.workspace)
        native.mark_initialized(root)
        with self.assertRaisesRegex(ValueError,"storage is missing"):
            native.prepare(self.workspace)
        self.assertFalse((root/"pgdata").exists())

    def test_occupied_port_refused_without_touching_process(self):
        with socket.socket() as server:
            server.bind(("127.0.0.1",0));server.listen()
            with self.assertRaisesRegex(ValueError,"occupied"):
                native.verify_free(server.getsockname()[1])
            self.assertGreater(server.fileno(),0)

    def test_major_version_mismatch_refuses_without_init(self):
        root,values=native.prepare(self.workspace)
        data=root/"pgdata";data.mkdir(mode=0o700)
        version=data/"PG_VERSION";version.write_text("16");version.chmod(0o600)
        with patch.object(native,"command") as command:
            with self.assertRaisesRegex(ValueError,"major version changed"):
                native.init_postgres(root,Path("/fixture/runtime"),values)
            command.assert_not_called()

if __name__=="__main__":
    unittest.main()

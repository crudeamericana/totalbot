import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import ollama_runtime as runtime

class RuntimeTest(unittest.TestCase):
    def test_archive_rejects_traversal_and_unsafe_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            target=Path(tmp)/"fixture.tgz"
            for bad in ("../outside","/absolute"):
                with tarfile.open(target,"w:gz") as t:
                    for name in ("ollama",bad):
                        item=tarfile.TarInfo(name); item.size=1
                        t.addfile(item,io.BytesIO(b"x"))
                with self.assertRaisesRegex(ValueError,"Unsafe"):
                    runtime.validate_members(target)
            with tarfile.open(target,"w:gz") as t:
                item=tarfile.TarInfo("ollama");item.size=1;t.addfile(item,io.BytesIO(b"x"))
                link=tarfile.TarInfo("alias");link.type=tarfile.SYMTYPE;link.linkname="../outside";t.addfile(link)
            with self.assertRaisesRegex(ValueError,"Unsafe"):
                runtime.validate_members(target)

    def test_no_download_when_declined(self):
        with tempfile.TemporaryDirectory() as tmp:
            workspace=Path(tmp)/"workspace";workspace.mkdir()
            with patch.object(runtime.sys,"platform","darwin"), patch.object(runtime.shutil,"which",return_value=None), patch.object(runtime,"download") as download, patch.object(runtime.shutil,"disk_usage",return_value=type("Disk",(),{"free":3*1024**3})()):
                with self.assertRaisesRegex(ValueError,"cancelled"):
                    runtime.ensure(workspace,lambda _:False,lambda *a,**k:None)
                download.assert_not_called()
            self.assertFalse((workspace.parent/"runtime").exists())

    def test_cached_runtime_manifest_detects_changed_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"runtime";root.mkdir()
            expected=Path(tmp)/"manifest.json"
            expected.write_text(json.dumps({"ollama":{"sha256":hashlib.sha256(b"fixture").hexdigest()}}))
            (root/"ollama").write_bytes(b"fixture")
            with patch.object(runtime,"__file__",str(expected.with_name("ollama_runtime.py"))):
                pinned=expected.with_name("ollama-darwin-manifest.json");expected.rename(pinned)
                runtime.verify_manifest(root)
                (root/"ollama").write_bytes(b"changed")
                with self.assertRaisesRegex(ValueError,"content changed"):
                    runtime.verify_manifest(root)

if __name__=="__main__":
    unittest.main()

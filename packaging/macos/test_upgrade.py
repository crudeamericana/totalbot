"""Same-schema update tests using actual temporary directories and private settings."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import upgrade

class UpgradeTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name)
        self.old=self.base/"workspace"
        self.new=self.base/".prepare.fixture"
        for root,version in ((self.old,"a"*40),(self.new,"b"*40)):
            root.mkdir(mode=0o700)
            mark=root/upgrade.MARKER
            mark.write_text(version)
            mark.chmod(0o600)
            (root/"prisma/migrations/001").mkdir(parents=True)
            (root/"prisma/schema.prisma").write_text("synthetic schema")
            (root/"prisma/migrations/001/migration.sql").write_text("fixture")
            (root/"setup.py").write_text(version)
        values=upgrade.wizard.local_stack.config(self.old)
        self.urls=upgrade.wizard.local_stack.urls(values)
        env=self.old/".env"
        env.write_text(f'DATABASE_URL="{self.urls[0]}"\nREDIS_URL="{self.urls[1]}"\n')
        env.chmod(0o600)
        cache=self.old/".zipbot-models"
        cache.mkdir(mode=0o700)
        (cache/"fixture").write_text("model-data")
        self.backup=self.base/("previous-"+"a"*40)

    def test_same_schema_update_retains_local_store_identity_and_backup(self):
        message=upgrade.upgrade(self.old,self.new)
        self.assertIn("Updated",message)
        self.assertEqual((self.old/"setup.py").read_text(),"b"*40)
        self.assertEqual((self.backup/"setup.py").read_text(),"a"*40)
        self.assertEqual((self.old/".env").read_bytes(),(self.backup/".env").read_bytes())
        self.assertEqual((self.old/".zipbot-models/fixture").read_text(),"model-data")
        self.assertEqual(upgrade.wizard.local_stack.urls(upgrade.wizard.local_stack.config(self.old)),self.urls)
        self.assertFalse(self.new.exists())

    def test_native_store_stays_outside_versioned_workspace(self):
        native=self.base/"native-store";native.mkdir(mode=0o700)
        (self.old/upgrade.wizard.local_stack.FILE).rename(native/upgrade.wizard.local_stack.FILE)
        (native/"history.fixture").write_text("persisted")
        upgrade.upgrade(self.old,self.new)
        self.assertEqual((native/"history.fixture").read_text(),"persisted")
        self.assertFalse((self.old/upgrade.wizard.local_stack.FILE).exists())
        self.assertEqual(upgrade.wizard.local_stack.urls(upgrade.native_stores.existing_values(self.old)),self.urls)

    def test_schema_change_refuses_before_writes(self):
        (self.new/"prisma/migrations/001/migration.sql").write_text("changed")
        with self.assertRaisesRegex(ValueError,"database schema"):
            upgrade.upgrade(self.old,self.new)
        self.assertFalse(self.backup.exists())
        self.assertEqual((self.old/"setup.py").read_text(),"a"*40)
        self.assertFalse((self.new/".env").exists())

    def test_second_rename_failure_restores_original_workspace(self):
        rename=os.rename
        def fail_second(source,dest):
            if source==self.new: raise OSError("fixture")
            return rename(source,dest)
        with patch.object(upgrade.os,"rename",side_effect=fail_second):
            with self.assertRaises(OSError): upgrade.upgrade(self.old,self.new)
        self.assertEqual((self.old/"setup.py").read_text(),"a"*40)
        self.assertFalse(self.backup.exists())

    def test_active_session_refuses_update(self):
        with upgrade.session_lock(self.old):
            with self.assertRaisesRegex(ValueError,"Another ZipBot"):
                upgrade.upgrade(self.old,self.new)
        self.assertFalse(self.backup.exists())

    def test_symlink_model_cache_refused(self):
        (self.old/".zipbot-models/link").symlink_to(self.base/"unrelated")
        with self.assertRaisesRegex(ValueError,"Unsafe model"):
            upgrade.upgrade(self.old,self.new)
        self.assertFalse(self.backup.exists())

if __name__ == "__main__":
    unittest.main()

"""Portable tests: exact allowlist, private snapshot and interrupt boundaries."""
import os
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

import native_migration as m
import native_stores as native


class NativeMigration(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name)
        self.previous="a"*40
        self.current="b"*40
        self.workspace=self.base/"workspace"
        self.stage=self.base/".prepare.fixture"
        for root,version in ((self.workspace,self.previous),(self.stage,self.current)):
            root.mkdir(mode=0o700)
            marker=root/".zipbot-package-source"
            marker.write_text(version+"\n");marker.chmod(0o600)
        self.root,self.values=native.prepare(self.workspace)
        db,redis=native.local_stack.urls(self.values)
        for root in (self.workspace,self.stage):
            env=root/".env"
            env.write_text(f'DATABASE_URL="{db}"\nREDIS_URL="{redis}"\n')
            env.chmod(0o600)
        (self.root/"history").write_text("original")
        self.clone=self.base/".migration.fixture/native-store"
        self.clone.parent.mkdir(mode=0o700)
        shutil.copytree(self.root,self.clone)
        (self.clone/"history").write_text("migrated")

    def test_exact_schema_addition_only(self):
        root=Path(__file__).resolve().parents[2]
        current=(root/"prisma/schema.prisma").read_bytes()
        old_schema=current.replace(b"  localDispatches LocalRoutineDispatch[]\n\n",b"")
        start=old_schema.index(b"// Local-only transactional outbox.")
        end=old_schema.index(b"model TriggerSubscription {",start)
        old_schema=old_schema[:start]+old_schema[end:]
        old={m.SCHEMA:old_schema,"prisma/migrations/old/migration.sql":b"old"}
        new={**old,m.SCHEMA:current,m.ADDITION:(root/m.ADDITION).read_bytes()}
        self.assertTrue(m.transition(old,new))
        self.assertFalse(m.transition(old,{**new,m.ADDITION:b"DROP TABLE"}))
        self.assertFalse(m.transition(old,{**new,"prisma/migrations/old/migration.sql":b"edited"}))
        self.assertFalse(m.transition(old,{**new,"prisma/migrations/new/migration.sql":b"extra"}))
        self.assertFalse(m.transition(old,{**new,m.SCHEMA:current+b"\n"}))

    def test_snapshot_is_fingerprint_checked_and_refuses_symlink(self):
        self.assertNotEqual(m.manifest(self.root),m.manifest(self.clone))
        (self.root/"bad").symlink_to(self.base/"outside")
        with self.assertRaisesRegex(ValueError,"link"):
            m.manifest(self.root)

    def test_success_retains_original_and_verified_identity(self):
        m.commit(self.workspace,self.stage,self.clone,self.previous,self.current)
        self.assertEqual((self.root/"history").read_text(),"migrated")
        self.assertEqual((self.base/("previous-native-"+self.previous)/"history").read_text(),"original")
        self.assertEqual(native.existing_values(self.workspace),self.values)
        self.assertFalse((self.base/m.JOURNAL).exists())

    def test_every_failed_swap_restores_original(self):
        for fail in range(1,5):
            with self.subTest(fail=fail):
                # A separate pristine fixture for each rename failure.
                self.setUp()
                actual=os.rename
                counter={"count":0}
                def rename(source,dest):
                    counter["count"]+=1
                    if counter["count"]==fail:raise OSError("fixture interruption")
                    return actual(source,dest)
                with patch.object(m.os,"rename",side_effect=rename):
                    with self.assertRaises(OSError):
                        m.commit(self.workspace,self.stage,self.clone,self.previous,self.current)
                self.assertEqual((self.root/"history").read_text(),"original")
                self.assertEqual(native.local_stack.private_read(self.workspace/".zipbot-package-source").strip(),self.previous)
                self.assertFalse((self.base/m.JOURNAL).exists())

    def test_crash_recovery_keeps_both_copies(self):
        m.write_journal(self.base,self.previous,self.current)
        os.rename(self.workspace,self.base/("previous-"+self.previous))
        os.rename(self.root,self.base/("previous-native-"+self.previous))
        os.rename(self.clone,self.root)
        os.rename(self.stage,self.workspace)
        message=m.recover(self.base)
        self.assertIn("recovered",message)
        self.assertEqual((self.root/"history").read_text(),"original")
        self.assertEqual((self.base/("failed-native-"+self.current)/"history").read_text(),"migrated")
        self.assertFalse((self.base/m.JOURNAL).exists())


if __name__=="__main__":unittest.main()

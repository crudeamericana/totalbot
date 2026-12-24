import contextlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from tools import local_models as models
import importlib.util
spec=importlib.util.spec_from_file_location("wizard_local_models",Path(__file__).resolve().parents[2]/"setup.py")
wizard=importlib.util.module_from_spec(spec)
spec.loader.exec_module(wizard)

def fixture(ram=16, available=12, disk=30):
    return {"system":"Linux","arch":"x86_64","cpu":"fixture","cores":8,
            "ram":ram*models.GIB,"available":available*models.GIB,
            "gpus":[],"disk":disk*models.GIB}

class LocalModels(unittest.TestCase):
    def test_catalog_is_strict_and_recommendations_consider_actual_resources(self):
        entries=models.catalog()
        self.assertEqual(len(entries),4)
        for entry in entries:
            self.assertEqual(len(entry["digest"]),64)
            self.assertEqual(entry["license"],"Apache-2.0")
        self.assertEqual(models.fit(entries[2],fixture()),"likely")
        self.assertEqual(models.recommendation(entries,fixture()),2)
        self.assertEqual(models.recommendation(entries,fixture(32,24,30)),2)
        self.assertEqual(models.fit(entries[2],fixture(16,4)),"memory")
        self.assertEqual(models.fit(entries[0],fixture(8,6,2)),"disk")
        high=fixture(8,4);high["gpus"]=[{"name":"fixture","available":16*models.GIB,"unified":False}]
        self.assertEqual(models.fit(entries[2],high),"likely")
        self.assertEqual(models.fit(entries[0],fixture(8,6,2),installed=True),"likely")
        self.assertIsNone(models.model_by_id("https://foreign.example/model"))
    def test_cloud_and_endpoint_overrides_are_not_inherited(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{"OLLAMA_HOST":"https://REMOTE.example","OLLAMA_NO_CLOUD":"0","OLLAMA_MODELS":"/wrong","HTTP_PROXY":"http://remote","AI_GATEWAY_API_KEY":"fixture-do-not-forward","BETTER_AUTH_SECRET":"fixture-do-not-forward"},clear=False):
            env=models.daemon_env(Path(tmp))
            self.assertEqual(env["OLLAMA_HOST"],"127.0.0.1:11435")
            self.assertEqual(env["OLLAMA_NO_CLOUD"],"1")
            self.assertEqual(env["OLLAMA_MODELS"],str(Path(tmp)/models.CACHE))
            self.assertNotIn("HTTP_PROXY",env)
            self.assertNotIn("AI_GATEWAY_API_KEY",env)
            self.assertNotIn("BETTER_AUTH_SECRET",env)
    def test_denied_download_no_external_pull_and_daemon_stops(self):
        proc=Mock()
        with tempfile.TemporaryDirectory() as tmp, patch.object(models,"hardware",return_value=fixture()), patch.object(models,"report"),patch.object(models.shutil,"which",return_value="/fixture/ollama"),patch.object(models,"start_daemon",return_value=(proc,{})),patch.object(models,"stop_daemon") as stop,patch.object(models,"installed_models",return_value={}),patch.object(models,"verify_registry") as registry,patch.object(models.subprocess,"run") as run:
            with self.assertRaisesRegex(ValueError,"download cancelled"):
                with models.prepare(Path(tmp),lambda *a:"1",Mock(side_effect=[True,False])):self.fail()
            run.assert_not_called();registry.assert_not_called();stop.assert_called_once_with(proc)
    def test_download_requires_pinned_manifest_then_official_cli_and_verifies(self):
        entry=models.catalog()[0];proc=Mock()
        with tempfile.TemporaryDirectory() as tmp, patch.object(models,"hardware",return_value=fixture()),patch.object(models,"report"),patch.object(models.shutil,"which",return_value="/fixture/ollama"),patch.object(models,"start_daemon",return_value=(proc,{"safe":"yes"})),patch.object(models,"stop_daemon") as stop,patch.object(models,"installed_models",return_value={}),patch.object(models,"verify_registry") as registry,patch.object(models,"verified_model") as verify,patch.object(models.subprocess,"run") as run:
            with models.prepare(Path(tmp),lambda *a:"1",lambda *a:True) as selected:
                self.assertEqual(selected,entry["id"])
                run.assert_called_once_with(["/fixture/ollama","pull",entry["id"]],env={"safe":"yes"},check=True)
                registry.assert_called_once_with(entry);verify.assert_called_once_with(entry);stop.assert_not_called()
            stop.assert_called_once_with(proc)
    def test_cached_restart_never_contacts_registry_and_remote_model_rejected(self):
        entry=models.catalog()[0];proc=Mock()
        with tempfile.TemporaryDirectory() as tmp, patch.object(models,"hardware",return_value=fixture()),patch.object(models,"report"),patch.object(models.shutil,"which",return_value="/fixture/ollama"),patch.object(models,"start_daemon",return_value=(proc,{})),patch.object(models,"stop_daemon"),patch.object(models,"installed_models",return_value={entry["id"]:entry["digest"]}),patch.object(models,"request",return_value={"capabilities":["tools"],"remote_host":"https://remote"}),patch.object(models.subprocess,"run") as run,patch.object(models,"verify_registry") as registry:
            with self.assertRaisesRegex(ValueError,"remote model"):
                with models.prepare(Path(tmp),lambda *a:"1",lambda *a:True):self.fail()
            registry.assert_not_called();run.assert_not_called()
    def test_wrong_registry_digest_denied_before_pull(self):
        entry=models.catalog()[0];proc=Mock()
        with tempfile.TemporaryDirectory() as tmp,patch.object(models,"hardware",return_value=fixture()),patch.object(models,"report"),patch.object(models.shutil,"which",return_value="/fixture/ollama"),patch.object(models,"start_daemon",return_value=(proc,{})),patch.object(models,"stop_daemon"),patch.object(models,"installed_models",return_value={}),patch.object(models,"verify_registry",side_effect=ValueError("manifest changed")),patch.object(models.subprocess,"run") as run:
            with self.assertRaisesRegex(ValueError,"manifest changed"):
                with models.prepare(Path(tmp),lambda *a:"1",lambda *a:True):self.fail()
            run.assert_not_called()
    def test_local_model_setup_needs_no_gateway_or_provider_key(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)),patch.object(wizard.getpass,"getpass",side_effect=["postgres://user:x@localhost:5432/test","redis://localhost:6379"]) as prompt:
            wizard.local_env(model_override="ollama_local")
            child=wizard.local_runtime_env()
            self.assertEqual(child["ZIPBOT_MODEL_MODE"],"ollama_local")
            self.assertNotIn("AI_GATEWAY_API_KEY",child)
            self.assertNotIn("COMPOSIO_API_KEY",child)
            self.assertEqual(prompt.call_count,2)
    def test_local_model_session_refuses_hosted_memory(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)),patch.object(wizard.getpass,"getpass",side_effect=["postgres://user:x@remote.example:5432/test","redis://localhost:6379"]):
            wizard.local_env(model_override="ollama_local")
            with self.assertRaisesRegex(ValueError,"local Postgres and Redis"):
                wizard.local_runtime_env()
    def test_scan_option_has_no_runtime_launch_or_download(self):
        with patch.object(wizard.sys,"argv",["setup.py","--scan-local-models"]),patch.object(models,"hardware",return_value=fixture()),patch.object(models,"report") as report,patch.object(models,"prepare") as prepare:
            wizard.main();report.assert_called_once();prepare.assert_not_called()

    def test_selected_model_reaches_actual_next_and_migration_environment(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(wizard,"ROOT",Path(tmp)),patch.object(wizard,"local_preflight"),patch.object(wizard,"confirm",return_value=True),patch.object(wizard,"ask",return_value="existing"),patch.object(wizard,"local_env"),patch.object(wizard,"local_runtime_env",return_value={"ZIPBOT_MODEL_MODE":"ollama_local","ZIPBOT_LOCAL_WEB_ONLY":"1"}),patch.object(models,"prepare",return_value=contextlib.nullcontext(models.catalog()[0]["id"])),patch.object(wizard,"run") as run:
            wizard.local("ollama_local")
            for call in run.call_args_list:
                if "migrate" in call.args[0] or "dev" in call.args[0]:
                    self.assertEqual(call.kwargs["env"]["ZIPBOT_LOCAL_MODEL"],models.catalog()[0]["id"])
                    self.assertEqual(call.kwargs["env"]["ZIPBOT_MODEL_MODE"],"ollama_local")

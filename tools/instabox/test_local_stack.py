import importlib.util
import errno
import os
import socket
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from tools import local_stack
s=importlib.util.spec_from_file_location("zipbot_local_wizard",ROOT/"setup.py")
wizard=importlib.util.module_from_spec(s);s.loader.exec_module(wizard)

class LocalStack(unittest.TestCase):
    def test_random_private_config_stable_and_loopback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            values=local_stack.config(root)
            self.assertEqual(local_stack.config(root),values)
            self.assertNotEqual(values["ZIPBOT_DB_PASSWORD"],values["ZIPBOT_REDIS_PASSWORD"])
            self.assertNotEqual(values["ZIPBOT_DB_PORT"],values["ZIPBOT_REDIS_PORT"])
            if os.name=="posix": self.assertEqual((root/local_stack.FILE).stat().st_mode&0o777,0o600)
            db,redis=local_stack.urls(values)
            self.assertIn("@127.0.0.1:",db)
            self.assertIn("@127.0.0.1:",redis)
            args=local_stack.command(root,values,"up")
            self.assertIn("--wait",args)
            self.assertNotIn(values["ZIPBOT_DB_PASSWORD"],args)
            self.assertNotIn(values["ZIPBOT_REDIS_PASSWORD"],args)
            self.assertNotIn("--volumes",local_stack.command(root,values,"stop"))
            compose=(ROOT/"compose.local.yml").read_text()
            self.assertEqual(compose.count('127.0.0.1:'),2)
            self.assertIn("pgvector/pgvector:0.8.7-pg17-trixie",compose)
    def test_existing_env_mismatch_never_starts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            values=local_stack.config(root)
            p=root/".env";p.write_text('DATABASE_URL="postgresql://remote/customer"\n');p.chmod(0o600)
            with patch.object(wizard,"run") as run:
                with self.assertRaisesRegex(ValueError,"does not match"):
                    local_stack.start(root,values,run)
                run.assert_not_called()
    def test_auto_local_env_needs_only_model_and_optional_apps(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            values=local_stack.config(root)
            with patch.object(wizard,"ROOT",root),patch.object(wizard,"ask",return_value="byok"),patch.object(wizard.getpass,"getpass",side_effect=["","fixture-gateway"]) as ask:
                wizard.local_env(local_stack.urls(values))
                self.assertEqual(ask.call_count,2)
            local_stack.verify_app_env(root,values)
            with patch.object(wizard,"run") as run:
                local_stack.start(root,values,run)
                run.assert_called_once()
                self.assertIn("--wait",run.call_args.args[0])
    def test_remote_docker_context_rejected(self):
        with patch.dict(os.environ,{"DOCKER_HOST":"ssh://remote"},clear=True),patch.object(wizard,"run") as run:
            with self.assertRaisesRegex(ValueError,"remote daemons"):
                local_stack.check_docker(run,ROOT)
            run.assert_not_called()
        with patch.dict(os.environ,{},clear=True),patch.object(wizard,"run",side_effect=["context","tcp://remote"]) as run:
            with self.assertRaisesRegex(ValueError,"remote daemons"):
                local_stack.check_docker(run,ROOT)
    def test_existing_env_local_dev_builds_avatar_before_migration(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)),patch.object(wizard,"local_preflight"),patch.object(wizard,"confirm",return_value=True),patch.object(wizard,"ask",return_value="existing"),patch.object(wizard,"local_env") as env,patch.object(wizard,"local_runtime_env",return_value={"DATABASE_URL":"fixture","ZIPBOT_LOCAL_WEB_ONLY":"1"}),patch.object(wizard,"run") as run:
            wizard.local()
            env.assert_called_once_with()
            commands=[x.args[0] for x in run.call_args_list]
            self.assertEqual(commands[0],["pnpm","--filter","botstack...","--fail-if-no-match","install","--frozen-lockfile","--ignore-scripts"])
            self.assertEqual(commands[1],["pnpm","--filter","open-bot-avatar","build"])
            self.assertEqual(commands[3],["pnpm","exec","prisma","migrate","deploy"])
            self.assertEqual(commands[4],["pnpm","dev","--hostname","127.0.0.1","--port","3000"])
    def test_declining_local_docker_creates_nothing(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(wizard,"ROOT",Path(tmp)),patch.object(wizard,"local_preflight"),patch.object(wizard,"confirm",side_effect=[True,False]),patch.object(wizard,"ask",return_value="docker"),patch.object(wizard,"need"),patch.object(local_stack,"check_docker"),patch.object(wizard,"run") as run:
            wizard.local()
            run.assert_not_called()
            self.assertEqual(list(Path(tmp).iterdir()),[])
    def test_version_mismatch_stops_before_resources(self):
        with patch.object(wizard,"need"),patch.object(wizard,"run",return_value="v24.24.0"):
            with self.assertRaisesRegex(ValueError,"26.15"):
                wizard.local_preflight()
        with patch.object(wizard,"need"),patch.object(wizard,"run",side_effect=["v26.15.0","11.25.0"]):
            with self.assertRaisesRegex(ValueError,"12.29.0"):
                wizard.local_preflight()


    def test_port_conflict_stops_before_resources(self):
        with patch.object(wizard,"need"),patch.object(wizard,"run",side_effect=["v26.15.0","12.29.0"]),patch.object(wizard.socket,"socket") as sock:
            sock.return_value.__enter__.return_value.connect_ex.return_value=errno.ECONNREFUSED
            sock.return_value.__enter__.return_value.bind.side_effect=OSError("occupied")
            with self.assertRaisesRegex(ValueError,"port 3000"):
                wizard.local_preflight()
            sock.return_value.__enter__.return_value.bind.assert_called_once_with(("127.0.0.1",3000))
    def test_all_next_dotenv_overrides_block_local_setup(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(wizard,"ROOT",Path(tmp)):
            for name in (".env.local",".env.development.local",".env.development",".env.production.local",".env.production"):
                override=Path(tmp)/name;override.write_text("DATABASE_URL=postgresql://foreign.example/data")
                try:
                    with self.assertRaisesRegex(ValueError,"may override"):
                        wizard.local_runtime_env()
                finally:override.unlink()

    def test_migration_uses_selected_env_not_ambient_remote_database(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            values=local_stack.config(root)
            db,redis=local_stack.urls(values)
            path=root/".env";path.write_text(f'DATABASE_URL="{db}"\nREDIS_URL="{redis}"\nBETTER_AUTH_URL="http://localhost:3000"\nBETTER_AUTH_SECRET="fixture-test-only-long-secret-123456789"\nAI_GATEWAY_API_KEY="fixture-gateway"\n');path.chmod(0o600)
            with patch.object(wizard,"ROOT",root),patch.dict(os.environ,{"DATABASE_URL":"postgresql://wrong/production","DATABASE_URL_UNPOOLED":"postgresql://wrong/production","REDIS_URL":"redis://wrong"},clear=False):
                child=wizard.local_runtime_env((db,redis))
                self.assertEqual(child["DATABASE_URL"],db)
                self.assertEqual(child["DATABASE_URL_UNPOOLED"],db)
                self.assertEqual(child["REDIS_URL"],redis)
            path.write_text(f'DATABASE_URL="{db}"\nDATABASE_URL_UNPOOLED="postgresql://wrong/production"\nREDIS_URL="{redis}"\n')
            with patch.object(wizard,"ROOT",root),self.assertRaisesRegex(ValueError,"do not match"):
                wizard.local_runtime_env((db,redis))
            (root/".env.local").write_text("DATABASE_URL=postgresql://wrong/production")
            with patch.object(wizard,"ROOT",root),self.assertRaisesRegex(ValueError,"may override"):
                wizard.local_runtime_env((db,redis))

    def test_local_ai_rejects_transport_overrides_before_migration(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(wizard,"ROOT",Path(tmp)):
            path=Path(tmp)/".env"
            db="postgresql://u:p@localhost:5432/db"
            redis="redis://localhost:6379"
            for name, value in (("DATABASE_URL",db+"?host=remote.example"),("DATABASE_URL",db+"?%68ost=remote.example"),("DATABASE_URL_UNPOOLED",db+"?host=remote.example"),("REDIS_URL",redis+"#fragment")):
                config={"DATABASE_URL":db,"REDIS_URL":redis,"BETTER_AUTH_URL":"http://localhost:3000","BETTER_AUTH_SECRET":"fixture-only-secret-123456789012345"}
                config[name]=value
                path.write_text("".join(f'{key}="{val}"\n' for key,val in config.items()))
                path.chmod(0o600)
                with patch.object(wizard,"confirm",return_value=True),self.assertRaisesRegex(ValueError,"no migration attempted"):
                    wizard.local_runtime_env(model_override="ollama_local")

import json
from pathlib import Path
import tempfile
import unittest
import release_policy as policy


class ReleasePolicy(unittest.TestCase):
    def test_development_is_allowed_but_not_public(self):
        policy.check_settings({})
        with self.assertRaises(ValueError):
            policy.check_settings({"ZIPBOT_RELEASE": "1"})

    def test_requires_identity_and_notary_and_bundled_runtime(self):
        env = {"ZIPBOT_RELEASE": "1", "ZIPBOT_SIGN_IDENTITY": "fixture", "ZIPBOT_NOTARY_PROFILE": "fixture"}
        policy.check_settings(env)
        for change in ({"ZIPBOT_SIGN_IDENTITY": "-"}, {"ZIPBOT_NOTARY_PROFILE": ""}, {"ZIPBOT_BUNDLE_TOOLCHAIN": "0"}):
            with self.assertRaises(ValueError):
                policy.check_settings({**env, **change})

    def test_notary_without_identity_is_rejected_before_build(self):
        with self.assertRaises(ValueError):
            policy.check_settings({"ZIPBOT_NOTARY_PROFILE": "fixture"})

    def test_only_explicit_accepted_notary_result_passes(self):
        with tempfile.TemporaryDirectory() as root:
            result = Path(root) / "result.json"
            for status in ("Invalid", "In Progress", "Rejected", None):
                result.write_text(json.dumps({"status": status}))
                with self.assertRaises(ValueError):
                    policy.check_notary(result)
            result.write_text("invalid json")
            with self.assertRaises(ValueError):
                policy.check_notary(result)
            result.write_text(json.dumps({"status": "Accepted"}))
            policy.check_notary(result)


if __name__ == "__main__":
    unittest.main()

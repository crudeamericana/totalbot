"""Fail-closed public release policy; never accesses signing credentials."""
import json
import os
import sys
from pathlib import Path


def check_settings(env):
    identity = env.get("ZIPBOT_SIGN_IDENTITY", "-")
    profile = env.get("ZIPBOT_NOTARY_PROFILE", "")
    release = env.get("ZIPBOT_RELEASE", "0")
    if release not in ("0", "1"):
        raise ValueError("ZIPBOT_RELEASE must be 0 or 1.")
    if profile and identity == "-":
        raise ValueError("Notarization requires an existing Developer ID Application signing identity.")
    if release == "1" and (not identity or identity == "-" or not profile or env.get("ZIPBOT_BUNDLE_TOOLCHAIN", "1") != "1"):
        raise ValueError("Public release requires Developer ID signing, notary profile and the bundled toolchain.")


def check_notary(path):
    # Do not output the response or profile. Only an explicit Accepted status
    # allows promotion to stapling and Gatekeeper assessment.
    result = json.loads(Path(path).read_text())
    if not isinstance(result, dict) or result.get("status") != "Accepted":
        raise ValueError("Apple did not accept the notarization. No release image was written.")


def main():
    try:
        if sys.argv[1:] == ["settings"]:
            check_settings(os.environ)
        elif len(sys.argv) == 3 and sys.argv[1] == "notary":
            check_notary(sys.argv[2])
        else:
            raise ValueError("Invalid release verification command.")
    except (ValueError, OSError):
        print("ZipBot release validation failed. Review signing/notary configuration and result.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

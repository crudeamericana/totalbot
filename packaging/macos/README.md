# ZipBot for macOS: packaging foundation

A small native SwiftUI launcher for macOS 14+ with a universal arm64/x86_64
build. It packages the exact committed ZipBot source, opens the existing
interactive installer in Terminal, and gives users a clear on-device or free
cloud model choice. It is **not yet a self-contained runtime**: Python 3,
Node 26.15+, pnpm 12.29.0 and Docker Compose or dedicated local
PostgreSQL/Redis are required. The existing wizard checks prerequisites,
hardware, downloads and explicit confirmations; no model or account is
provisioned merely by launching the app.

## Build on a Mac

In a reviewed clean checkout with Xcode command line tools:

```sh
python3 -B packaging/macos/test_package.py
packaging/macos/build.sh "$HOME/Desktop/ZipBot-dev.dmg"
```

The output must not already exist. The archive is derived from the exact Git
commit; ignored local data and untracked secrets are not packaged. The
build creates a universal app, signs it ad hoc, puts it beside an Applications
shortcut, verifies the image and prints its SHA-256. Ad hoc is for controlled
development only: do not distribute this as a trusted public release or
instruct users to bypass Gatekeeper.

For a later, authorized release using an existing Developer ID Application
certificate and an existing notarytool Keychain profile, explicitly set
`ZIPBOT_SIGN_IDENTITY` and `ZIPBOT_NOTARY_PROFILE` when invoking the same
build. The script signs with hardened runtime, submits only when the notary
profile is supplied, staples and verifies the ticket. No enrollment, account
creation or credential entry is automated. See
[Apple's distribution packaging guide](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution).
Source selection is reproducible; signing timestamps, the SDK/compiler and
disk-image metadata mean the final signed binary is not necessarily bit-for-bit
reproducible.

## Data and lifecycle

- The launcher never modifies the app bundle or asks for administrator rights.
  A checksummed source archive is staged into a private
  `~/Library/Application Support/ZipBot/workspace` once. The installer keeps
  its private environment, model cache and storage configuration there.
- Reopening the same package retains the workspace and user's data. A different
  bundled source commit is refused rather than overwriting the existing
  workspace. A migration/backup-based update workflow is a separate launch
  gate; do not delete the directory to upgrade.
- Run on this Mac starts the existing local model setup. Use free cloud AI
  starts the existing OpenRouter-first local-control-plane setup. Both require
  the setup terminal to stay open; the web UI is opened after the terminal
  reports readiness. BYOK and cloud-hosted setup remain available in the
  main project wizard, not yet separate native launcher choices.
- Quit the launcher without stopping the active Terminal session, or use
  Control-C in the setup terminal to stop the web process and its managed model
  runner. Stop local storage opens the existing confirmation-based stop command.
  It does not delete Docker volumes or stored credentials.

## Verification and release gates

Portable Linux tests exercise the exact launch script on synthetic committed
archive fixtures, including paths with spaces, first-run/reopen, persistent
secret preservation, checksum failure, symlink/lock denial, version mismatch,
stop-without-install and non-Mac build refusal. The native UI and real DMG
cannot be built or tested on Linux. Before release, run the actual Mac build
on supported Apple Silicon and Intel hardware (or narrow the supported
architecture explicitly) and verify:

1. DMG mounts cleanly, drag to Applications works, correct bundle icon/title;
   source checksum, universal binary, Developer ID and notarization checks.
2. First run with no prerequisites guides installation without a payment card;
   no provider signup occurs without consent; actual hardware scan and explicit
   model download complete. Confirm private setup code and first chat.
3. Reopen restores the exact same workspace/history, quit and stop preserve
   data, and no background process/port is left unintentionally.
4. An interrupted setup resumes safely, corrupt bundle rejects, and a new
   version preserves old data. Complete and test an authenticated upgrade
   path before shipping updates.
5. Install on a clean supported macOS machine and repeat real local inference,
   provider authorization, approval and cross-owner isolation checks.

No native compilation, signing, notarization or Mac runtime proof has been
claimed as part of the Linux foundation.

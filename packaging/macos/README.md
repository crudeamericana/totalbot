# ZipBot for macOS

Native SwiftUI launcher for macOS 14+ and universal arm64/x86_64 packaging.
Choose on-device or free cloud AI in the launcher, see setup prompts and progress,
copy your private setup code, open the assistant only after the local server is
ready, and stop it from the launcher. Terminal is not required for the standard
native path. The package bundles the exact reviewed Node 26.15.0 and pnpm 12.29.0
macOS executables (both architectures); their official SHA-256/SHA-512 pins and
licenses are included. The build downloads these from official Node/npm sources
and aborts on checksum mismatch.

**Not yet fully self-contained:** Python 3 and Docker Compose must already be
installed and running. For local-model mode, the launcher can download a private, pinned official Ollama runtime after explicit confirmation (186 MB), verify the archive, exact file manifest and code signature, and retain it separately from the workspace. It uses an existing Ollama if available and does not install a system service. The launcher
links missing prerequisites and reuses the existing local wizard. It does not
install system software, create accounts, start paid plans or accept service terms
on the user's behalf. Local Docker stores are created with private random
credentials, and the reviewed model is downloaded only after explicit consent.
Free cloud AI uses the existing OpenRouter-first connection workflow. BYOK,
custom storage and hosted control planes remain in the advanced project wizard.

## Build on a Mac

In a reviewed clean checkout with Xcode command line tools:

```sh
python3 -B packaging/macos/test_package.py
python3 -B packaging/macos/test_desktop.py
python3 -B packaging/macos/test_upgrade.py
python3 -B packaging/macos/test_ollama_runtime.py
packaging/macos/build.sh "$HOME/Desktop/ZipBot-dev.dmg"
```

The output must not exist. The archive comes from the exact Git commit; ignored
data and untracked secrets are excluded. The build verifies both pinned runtime
archives, creates a universal app, signs it ad hoc, mounts an Applications
shortcut in a compressed disk image, and verifies the output. A development
build is not a trusted public release. `ZIPBOT_BUNDLE_TOOLCHAIN=0` is a
build-time development-only omission for environments with the exact external
toolchain; the normal image includes both architectures.

For an authorized public release, provide an existing Developer ID Application
certificate and existing notarytool Keychain profile through
`ZIPBOT_SIGN_IDENTITY` and `ZIPBOT_NOTARY_PROFILE`. The same script signs
nested runtimes with scoped JIT entitlements, signs the app and image with
hardened runtime, and submits/staples/verifies only when a notary profile is
supplied. No enrollment or credential entry is automated. See
[Apple's packaging guide](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution).
Source selection is reproducible; signing timestamps, SDK and disk-image metadata
mean signed output is not necessarily bit-for-bit reproducible.

## Data and lifecycle

The source archive is checksummed and staged once to private
`~/Library/Application Support/ZipBot/workspace`. It is never stored inside the
read-only app bundle. The native supervisor accepts only fixed, structured
prompts through its anonymous pipes, suppresses raw subprocess logs, keeps the
private setup code out of logs, and holds an exclusive session lock. Its child
web process is bound to loopback and it checks the actual local auth endpoint
before exposing Open ZipBot. It stops owned child process groups, never an
unrelated process. Quit waits for the supervised process to stop; local Docker
volumes persist, and Stop local storage requires separate confirmation.

For a new app version, stop the previous ZipBot session, then choose
**Install compatible update**. The updater requires the exact same Prisma
schema and migration bytes, an existing managed local store whose identity
matches its private configuration, and no active session. It preserves the
previous complete workspace, copies private settings and the local model
cache (APFS clone on macOS), and swaps source directories with rollback on
failure. The same Docker volume identity is retained. A schema-changing
update is refused until a tested database backup/migration path exists.
The previous workspace is retained and never silently deleted. If there is
a previous backup but the active workspace is missing after interrupted
setup, the launcher refuses to create an unrelated new database.

## Verification and release gates

Portable tests exercise real archive staging, checksum/lock/symlink denial,
supervised process termination, fixed prompt/argument handling, actual loopback
readiness, same-schema local store identity preservation and rollback on a
failed directory swap. No live customer database, mail or paid API is used.

Before public release verify on a clean supported Mac:

1. Actual DMG compile, mount, drag to Applications and native UI; universal
   executable, official runtime versions, code signature and notarization.
2. Download-to-first-reply with the actual prerequisites, private registration,
   hardware scan/model download and real local inference. No mandatory card.
   Verify the separately authorized real free-provider onboarding path.
3. Reopen restores the same assistant/history, stop and quit close supervised
   processes, and interrupted setup resumes safely.
4. Upgrade against real PostgreSQL with existing conversation history and
   model cache; prove preserved history. Design and test database backup and
   migration before permitting any schema-changing update.
5. Reduce remaining manual prerequisite setup and test on supported hardware.

The Linux checks do not establish macOS binary execution, Gatekeeper acceptance,
actual Mac chat or an upgraded live Mac database.

## macOS evidence (2026-12-24)

[Standard public macOS 15 runner](https://github.com/crudeamericana/totalbot/actions/runs/51691242314)
successfully compiled the native SwiftUI app for both architectures, executed
the bundled Node and pnpm binaries on Apple Silicon, verified ad hoc code
signing, made and mounted a real disk image, then staged and reopened its
committed source. This was a development image (not notarized). Twenty-two
portable tests passed on the Mac runner; the Linux-only build-refusal test
was skipped. Native UI use, real first reply and upgrade with live chat
history remain separate gates.

[Follow-up standard Intel Mac run](https://github.com/crudeamericana/totalbot/actions/runs/51692179877)
passed the latest native build, x64 bundled runtimes, DMG mount, app-only
dependency install and app typecheck. It downloaded and verified the pinned
private Ollama runtime, started its actual loopback server, and ran Qwen3 4B
through ZipBot's actual model adapter: real streamed reply plus synthetic tool
round trip completed in 73.892 seconds on four Intel CPU cores. No account,
paid inference or external action. Native managed-Docker first reply and
upgrade with actual persisted conversation history are still release gates.

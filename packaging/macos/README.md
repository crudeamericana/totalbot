# ZipBot for macOS

Native SwiftUI launcher for macOS 14+; universal launcher binary with architecture-specific native runtime packages.
Choose on-device or free cloud AI in the launcher, see setup prompts and progress,
copy your private setup code, open the assistant only after the local server is
ready, and stop it from the launcher. Terminal is not required for the standard
native path. The package bundles the exact reviewed Node 26.15.0 and pnpm 12.29.0
macOS executables (both architectures); their official SHA-256/SHA-512 pins and
licenses are included. The build downloads these from official Node/npm sources
and aborts on checksum mismatch.

The current native package includes Python 3.13.18, Node 26.15.0,
pnpm 12.29.0, private PostgreSQL 17.12 with pgvector 0.8.7, and Valkey 8.1.13.
For local-model mode, the launcher downloads the pinned official Ollama
runtime after consent, verifies the archive and exact file manifest, and
retains it in a private folder. New installations require neither Terminal
nor a separate Python/Docker installation. Existing Docker-based installations
retain their original stores and require their existing Docker engine until a
separately reviewed migration is available. Free cloud AI uses the existing
OpenRouter-first connection workflow; external provider consent is still
required. BYOK, custom storage and hosted control planes remain in the
advanced project wizard.

## Build on a Mac

In a reviewed clean checkout with Xcode command line tools:

```sh
python3 -B packaging/macos/test_package.py
python3 -B packaging/macos/test_desktop.py
python3 -B packaging/macos/test_upgrade.py
python3 -B packaging/macos/test_ollama_runtime.py
python3 -B packaging/macos/test_native_stores.py
packaging/macos/build.sh "$HOME/Desktop/ZipBot-$(uname -m)-dev.dmg"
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
unrelated process. Quit waits for the supervised process to stop; private native database data persists outside the workspace. Existing Docker
volumes are never deleted, and Stop local storage requires separate confirmation for legacy installations.

For a new app version, stop the previous ZipBot session, then choose
**Install compatible update**. The updater requires the exact same Prisma
schema and migration bytes, an existing managed local store whose identity
matches its private configuration, and no active session. It preserves the
previous complete workspace, copies private settings, and swaps source
directories with rollback on failure. New native model caches live outside
the versioned workspace in `model-runtime`; older in-workspace caches are
retained using an APFS clone on macOS. The same Docker volume identity is retained. An unreviewed schema-changing update is refused; the narrow reviewed
native migration path is described below.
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

## Native architecture-specific runtime (release candidate)

New installations use the bundled standalone CPython 3.13.18, PostgreSQL
17.12 with pgvector 0.8.7, and Valkey 8.1.13 (a Redis-protocol-compatible,
BSD-licensed database). No Homebrew, Docker, administrator access, system
service, or external storage account is used. The native source builds are
pinned to official upstream archive hashes. The package retains upstream
licenses: CPython and standalone build dependency notices, PostgreSQL/pgvector
licenses, Valkey and bundled dependency notices, alongside Node and pnpm.
Sources:
[Python build standalone](https://github.com/astral-sh/python-build-standalone/tree/20261215),
[PostgreSQL](https://www.postgresql.org/ftp/source/v17.12/),
[pgvector](https://github.com/pgvector/pgvector/tree/v0.8.7),
[Valkey](https://github.com/valkey-io/valkey/tree/8.1.13).

The SwiftUI binary is universal, but each image contains native database
binaries built for its build host. Produce an Apple Silicon
(`ZipBot-arm64.dmg`) on an arm64 Mac and an Intel (`ZipBot-x64.dmg`) on an
Intel Mac. A mismatch is refused rather than fetching or running a different
architecture. Prior Docker-based installations continue using their existing
volume identity; there is no automatic Docker-to-native database conversion.

Private native store state lives in `~/Library/Application Support/ZipBot/native-store`
outside the versioned application workspace. PostgreSQL and Valkey bind solely
to loopback with independent random credentials; the native supervisor owns
both child processes, checks authenticated readiness and pgvector version,
and gracefully shuts both down on web stop or quit. A missing identity,
occupied port, conflicting legacy configuration, changed queue configuration,
missing previously initialized database or queue files, or PostgreSQL major
mismatch fails closed. No unrelated process is killed.

Compatible updates retain the exact native storage identity, external model
cache and prior workspace. Existing development model caches are retained in
their original location rather than silently moved. The reviewed narrow native
transition below verifies a restored copy before activation; unreviewed
schema changes remain refused. The original database remains untouched.
The existing Vercel schedule/queue transport is retained for hosted installs.
A local automatic durable scheduler is not asserted by the native-store proof:
the local verification runs the actual tick/run dispatch seam, Valkey
auth/locks/idempotency and PostgreSQL durable state using synthetic data.

The branch-only standard macOS runners are development verification, not
signed/notarized public distribution. No real customer data or paid service is
used by these acceptance tests.

Verified: the standard Apple Silicon [native runtime run](https://github.com/crudeamericana/totalbot/actions/runs/51699108599)
compiled and reopened real authenticated stores, and [full package free-entry run](https://github.com/crudeamericana/totalbot/actions/runs/51700637539)
built and mounted the signed development image, ran bundled dependencies,
created the synthetic private account and assistant, and returned the official
OpenRouter authorization URL. The provider was not contacted and no account
or credentials were created externally. The actual Intel local first-reply
and persisted conversation upgrade acceptance is separate.


[Actual Intel native app and history-upgrade verification](https://github.com/crudeamericana/totalbot/actions/runs/51702292936)
passed from a mounted, ad hoc signed DMG with the pinned native stores.
A synthetic owner registered, received a real local Qwen3 reply, and kept
the same signed-in account, assistant and exact stored reply after the
compatible source update and restart. The model cache stayed outside the
versioned workspace. A real Valkey lock/routine dispatch test and clean
final shutdown passed. The compatible update used a simulated older
version marker and the same schema; no schema migration, live external
provider consent, trusted public notarization or automatic local scheduler
is claimed. See QA.md for detailed evidence.


## Public release gate
For a trusted public distribution build, set `ZIPBOT_RELEASE=1` together
with an existing Developer ID Application signing identity and notarytool
Keychain profile. The build validates all inputs before building; an
unsigned, incomplete, rejected or non-stapled artifact cannot be promoted
by this mode. It requires an explicit accepted notary response and a
successful Gatekeeper disk-image assessment before writing the requested
output. No Apple account, certificate, fee or submission is needed for the
standard development build. The release gate tests use synthetic responses;
actual trusted signing requires the owner's existing Developer ID and
authorized notary profile.

Local routines run automatically only while the local ZipBot app is open.
They are durable across restart: one scheduled occurrence is persisted
atomically with the schedule advance, and overdue schedules coalesce.
If a process may have already started a turn before interruption, ZipBot
records an interrupted run rather than repeating potentially consequential
actions. Hosted installs retain the Vercel schedule/queue path. The outbox migration is additive. The reviewed transition from the prior
12-migration native package is described below; arbitrary schema changes
remain refused.


The [real native scheduler verification](https://github.com/crudeamericana/totalbot/actions/runs/51732003634)
also passed the automatic local routine claim and actual model turn
through the packaged web process, with private PostgreSQL/Valkey, duplicate
dispatch rejection, local first-reply history preservation on a compatible
update and supervised shutdown. No routine runs with the app closed.


## Reviewed native 12 → 13 schema upgrade

The only schema-changing upgrade admitted by this release is the exact
previous native schema to the exact reviewed scheduler schema/migration
0013 (both schema byte digests and new SQL digest pinned; every previous
migration unchanged). Docker/custom stores, unrelated changes, unclean or
missing native storage, mismatched migration ledgers, unsafe links and
insufficient disk space fail closed.

Stop ZipBot and select **Install compatible update**. ZipBot first makes a
private physical copy of both quiesced stores. It hashes every regular
file with SHA-256 and verifies the copy and untouched original. It restores
the copy on separate authenticated loopback ports, verifies all previous
Prisma checksums, fingerprints all original public application tables,
applies Prisma's reviewed migration to the copy, and checks the exact
expected new table and unchanged original data fingerprints. Only a
cleanly stopped, verified copy is eligible for activation.

The original native store and source are retained privately in
`previous-native-<version>` and `previous-<version>`. The updated copy
keeps the same credentials, session, model-cache location and ports. A
private journal protects all four directory swaps. If an interrupted
swap leaves the journal, the newer installer refuses normal startup; use
**Install compatible update** to restore the original. It will not remove
an active lock or kill an unrelated process. Failed candidates may remain
as private recovery copies; never delete the original backup until you
have checked your data. This is a physical backup for the same pinned
database runtime, not a general PostgreSQL major-version or arbitrary
schema migration mechanism.


[Actual Intel Mac schema-changing history upgrade](https://github.com/crudeamericana/totalbot/actions/runs/51736191521)
passed from the exact previous packaged source (12 migrations) to the
current mounted development DMG (13 migrations). A real local Qwen
conversation, signed-in owner, same assistant, downloaded model cache
and persistent queue data all survived; the untouched original backup
matched its byte-for-byte pre-update manifest; supervised shutdown
closed all private ports. Independent actual Linux native-store success
and injected mismatch-denial tests also passed. This is the narrow
reviewed native schema transition, not arbitrary future migrations.


## Reproducible open-source beta packages

The existing native builder has a separate ad-hoc beta path and needs no
Apple Developer account. It does not change the app's startup flow or
add any warning or authorization prompt of its own. macOS retains its
normal Gatekeeper behavior. From a clean reviewed source checkout on
the matching Mac architecture:

```sh
ZIPBOT_RELEASE=0 ZIPBOT_SIGN_IDENTITY=- ZIPBOT_NOTARY_PROFILE= ZIPBOT_BUNDLE_TOOLCHAIN=1 \
  packaging/macos/build.sh "$HOME/Desktop/ZipBot-$(uname -m).dmg"
```

The 2026-12-25 beta packages were built from exact product source
`6a1967d78f9fe653391668248b9796bf5a8dc131` on standard free public GitHub-hosted runners. Each
contains the complete pinned native runtime for its host architecture,
a universal launcher, the exact source archive, and existing license
notices. Both DMGs passed image verification, read-only mount, strict
ad-hoc signature, source hash, native runtime versions, actual local
private account and assistant startup, official OpenRouter redirect
(without external authorization), and compatible history reopen.
Each temporary Actions artifact contains the DMG, its SHA-256 checksum,
and source/architecture/signing metadata. These are beta artifacts,
not a notarized release or public launch.

- [Apple Silicon build](https://github.com/crudeamericana/totalbot/actions/runs/51753834345):
  `ZipBot-arm64.dmg`, SHA-256
  `9c1acc23ac5924f56ea0804433d5b0b707e7a87190cb67173a02b1269668f8e2`.
- [Intel build](https://github.com/crudeamericana/totalbot/actions/runs/51751741655):
  `ZipBot-x64.dmg`, SHA-256
  `6251eeb52c76dde54ad6bd57efe472c16dd80bbb2aaf2c8877d93f8359720c9e`.

Artifacts require a signed-in GitHub account and expire after one day.
A trusted future notarized build remains a separate explicit release
mode, not a prerequisite for this beta.

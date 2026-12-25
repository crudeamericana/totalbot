# Totalbot engineering verification — 2026-12-24

This is a local engineering hardening pass, not a hosted production acceptance. Baseline main: `646c4e131a32069d0de76f15fd675aef607d9093`. Verified with Node 26.15.0, pnpm 12.29.0, Python 3.12, locked packages. No real provider credentials, billing, external communications or public ports were used.

## Fixes

- `d8a6f07`: stream request bodies with a 64 KiB upper bound before JSON decoding, reject malformed content/UTF-8, require exact JSON media type, reclaim expired approvals and leases even when a worker is offline, always display active work before bounded history, suppress immediate duplicate UI mutations.
- `9bfae20`: extend loopback HTTP fixture to exercise owner actions, unauthenticated/cross-origin denial, existing-worker file proof and 30 warm reads.
- `f616842`: private local secret files, no silent overwrites, prompt again if interrupted before key admission, distinguish Gateway identity from BYOK.
- `b00218b`: reconcile imported CLI default-template and prune tests with the intentional Totalbot main default and workflow-free template.

## Reproduce

```sh
pnpm install --frozen-lockfile --ignore-scripts
DATABASE_URL=postgres://never-connected@localhost:1/test pnpm exec prisma generate
pnpm exec vitest run src/server/computer src/app/api/computer cli/src/steps/download cli/src/steps/vercel cli/src/run-setup-stop-after.test.ts src/server/testing/migration-guard.test.ts
pnpm exec vitest run src/server/computer/end-to-end.test.ts cli/src/run-setup.test.ts
pnpm typecheck
pnpm --filter create-botstack exec tsc --noEmit
python -B -m unittest discover -s tools/instabox -v
python -B -m unittest discover -s tools/totalbot-spike -v
pnpm exec vitest run --maxWorkers=2
```

## Observed evidence

- Focused TypeScript suite: 46 tests in 13 files passed; later expanded HTTP test passed, and both CLI suites passed after aligning two inherited expectations (10 run-setup + 9 prune tests). This is 65 distinct targeted TypeScript tests, plus the expanded repeat of one test. App and CLI typechecks passed; app typecheck repeated after the expanded test.
- 17 onboarding/installer tests and six Python worker/protocol tests passed. New tests use fake credentials and never touch real providers.
- Actual loopback route handlers, migrated isolated PGlite database, synthetic owner sessions, and real Python subprocess: list, provision, exact approve, reject, cancel, disable, re-enroll, replay/refusal, unconfigured wake denial, anonymous/cross-origin/cross-owner denial, worker enrollment, bounded file write and persisted result/event history verified. No browser clicks claimed. Mocked provider wake tests are separate from real provider use.
- 30 warm list requests on the HTTP fixture: median 39.3 ms, p95 74.2 ms (under other concurrent local work; not a production benchmark or UI load-time measurement).
- Full regression suite: started all 215 discovered test files (two workers); stopped after the bounded work window, exit 130, no final pass-count summary emitted. Two reported failures were inherited expectations for the upstream tag and absent CI workflow; both corrected and rerun successfully (19 tests). No full green result is claimed.

## Open release gates

- Actual Next runtime: Turbopack dev server announced readiness in 2.3s but cold root route did not respond within 120s. Supported webpack dev server announced readiness in 2.5s but its root compile did not respond within 90s. A real optimized Turbopack production build remained in compilation for over six minutes and was stopped. Short webpack diagnostic showed active CPU (worker 92–130%) and increasing RSS (135–368 MB), available host memory above 5 GB; logs gave no deterministic failure or identified dependency. Google Fonts HEAD succeeded. The temporary checkout also contained a 1.9 GB local package/tool cache (not in Git), a possible measurement confound, not an established cause. Cause remains unestablished; do not claim build completion or that production is inherently slow.
- The cloud browser could not connect to the isolated loopback server; local Chromium wrapper has no browser payload. No public tunnel was opened. Every user-interface button, browser layout/accessibility, cold and warm browser navigation, actual login/session and full visual behavior remain unverified. HTTP fixture exercises the same owner endpoint action contracts, not mouse interaction.
- Dedicated Vercel and InstaBox live account test, real database/Redis plan, real model and app credentials, explicit cost authorization and signed-in browser validation still required. Generic provider dispatch stays fail-closed. Browser worker execution, tenant roster, comprehensive metering, backup/restore are not release-ready.
- Upstream sign-up is open without email verification and the limiter is in-memory. Keep deployment access restricted until intentional single-owner/customer admission and usage controls are validated; no public customer launch yet.

Next acceptance: run the production build to completion on a stable clean checkout with the tool/package cache outside the source directory; run the actual app against dedicated test Postgres/Redis, perform real browser sign-in/setup and every button, run owner and worker concurrency/denial cases, and measure cold/warm page load. Then verify one controlled provider onboarding with explicit permission. Do not label as production-ready until these pass.

## P17 — real local runtime and typed Calendar read

The disposable Linux machine had 9.7 GiB RAM, 9 Xeon Platinum 8573C CPU cores,
and no detected GPU. The official Ollama v0.40.25 Linux amd64 archive was
verified against the published SHA-256. ZipBot's actual `tools.local_models.prepare`
started its own private cloud-disabled runner, checked the pinned Qwen3 4B
manifest, downloaded the 2.62 GB weights through Ollama, then checked the
installed digest and reported tool support. An actual native loopback chat
returned `ZIPBOT LOCAL OK` (36.73 s cold); a real function-call generation
selected `test_lookup` with Tacoma (40.35 s), and the final response incorporated
the synthetic tool result `ZIP-441` (25.45 s). These are observed CPU smoke
timings under concurrent engineering work, not hardware recommendations or
production benchmarks. No external model account/paid inference, personal
computer modification, real user data or external tool execution. Daemon stopped
at completion; repeated preparation used the verified cached weights.

A first real SDK streaming tool round trip invoked the correct tool once but
failed to produce final text within 240 seconds. Ollama v0.40.25's
[OpenAI compatibility source](https://github.com/ollama/ollama/blob/v0.40.25/openai/openai.go)
confirms `reasoning_effort: "none"` maps to native `Think=false`. Set that
only for the lightest CPU starter Qwen3 4B (the other models retain their
independent settings). The rerun of the actual ZipBot SDK, using the same
verified downloaded weights and no mocked transport, streamed one local
function invocation and the correct final answer in 79.25 seconds. This is
not a full local web-app acceptance. Reproduce with a running private,
verified pinned Qwen3 4B runner and installed locked dependencies:

```sh
ZIPBOT_RUN_LIVE_LOCAL_SMOKE=1 pnpm exec vitest run --maxWorkers=1 src/server/model-access/local-model.live.test.ts
```

Normal test runs skip that test; it never downloads anything or contacts a
cloud model. Six model adapter fixture tests also passed after the fix.
The earlier connector/agent/activity/migration and route fixtures passed
122 focused TypeScript checks (includes the six original model tests;
subsequent six are a rerun), alongside 40 installer and seven worker Python
tests, app/CLI typechecks and installer dry-run. No whole-suite green claim.

Calendar migration 0012 adds a typed operation and fixed UTC window; existing
Gmail digest and rows remain compatible. The owner approval binds the operation,
account identity, exact seven-day bounds and fixed read-only fields. Provider
dispatch rechecks account ownership and active request, claims at most once,
strips private fields and returns at most 20 events. Tests cover tampering,
foreign accounts, duplicate approvals, malformed responses, and activity UI
projection. Connections and Setup identify supported apps; the general catalog
remains visible but unsupported app connect controls are not promoted.

No real Composio Calendar authorization or live data read, actual OpenRouter or
eligible Groq consent and inference, fresh Docker installation (no Docker runtime
available), Mac signing, or public production rollout occurred.

## P18 — fresh native local setup, app boundaries, dependency review

On a clean disposable Linux checkout, signed Debian packages supplied PostgreSQL
17.12, pgvector 0.8.0 and Redis 8.0.2 without Docker or system installation.
PostgreSQL listened on private TCP loopback with password authentication and
Unix sockets disabled because this test filesystem does not support sockets.
The actual installer existing-stores path created a private .env, verified the
cached/reviewed Qwen3 4B model, installed the lockfile, built the avatar package,
generated Prisma and applied all 12 migrations. The next run applied none.
Next listened on loopback in 1.96 s. Actual HTTP synthetic signups denied a
missing setup code (403), accepted the correct code (200), created two separate
owners, redirected a new owner to assistant setup, created and opened the
assistant, returned usage 401/403/200 for anonymous/foreign-origin/owner calls,
loaded app approvals and denied cross-owner chat/read access. No production
resources or external accounts were used. Docker and Mac still unverified.

The first complete app chat attempted real local inference and returned no
successful text after 256 s, with a local model failure and no cloud fallback.
The baseline isolated retry observed the large first prompt (4,738 tokens) and
CPU prefill at 14.82–18.82 tokens/s; the retry was stopped once 3,072/4,738 tokens required 207.36 seconds, establishing the bottleneck. It is not a GPU or production benchmark.
The lightest CPU starter now conditionally omits unavailable app/mail/specialist
schemas and shortens its instructions without relaxing owner approval or
untrusted-content boundaries. Connected optional capabilities remain available.
41 focused tests passed on the compact/local-font/dependency candidate, including both absent and configured optional tools, owner/auth and chat-body boundaries; app and CLI typechecks passed. The actual compact full-app retry confirmed 3,773 input tokens (20.4% fewer than 4,738), but CPU prefill still required 225.71 s for 3,072 tokens (13.61 tokens/s); Ollama returned HTTP 500 at its five-minute limit and no successful reply/reload was verified. Do not silently extend the limit or route to cloud. The following on-demand schema increment addresses this measured bottleneck.

Local setup now refuses alternate .env override files and an occupied fixed
port 3000 before migrations; Next receives explicit port and loopback flags.
Web chat checks exact origin and bounds stream allocation to 64 KiB with 20k
cumulative text and 16 parts before dispatch. 42 installer tests and 29 focused
chat tests passed on the hardening commit, app typecheck passed. A concurrent
full regression launch was stopped after mixed-source and lint-timeout failures;
no full-suite green claim. Clean sequential final regression remains required.

The baseline production npm advisory audit reported 41 advisories. The patch
set upgrades the unused MySQL adapter dependency to patched 3.27.0 and the
queue's named `minimatch` dependency to its reviewed 11.0.13 export. A second
audit reported 40 CLI-only advisory paths (Vercel CLI local-build dependencies:
undici 5, tar 7, minimatch 10), zero app-root paths. This is not a claim of zero
vulnerabilities or exploitability. Vercel CLI 69.8.0 did not reduce these, so the
candidate was reverted rather than forcing unverified major overrides. These
CLI findings remain a public-release gate. The original local setup uses the
CLI only for hosted account/project API operations, not local build extraction.

The real local first page emitted Google Fonts download warnings and fell back
(16.09 s cold under concurrent work). The compact candidate cold root was 15.91 s with no Google Fonts warning; this establishes offline font availability, not a substantial measured cold-nav speed gain. The official OFL-1.1 Geist 1.10.0 package
provides the same variable fonts via local Next font assets; no Google Fonts
fetch is required. No paid upgrade or provider signup was made. QA deployment a0bdf0b completed (Next compiled in 6.8s) and the existing protected synthetic assistant and Connections pages loaded.

### P18 follow-through — verified full local web chat and tool execution

For the lightweight Qwen3 4B starter only, a per-turn local toolbox now
exposes a compact discovery schema and the explicitly relevant groups of
already permitted tools. A direct routine-list request gets just the read
schema; a direct no-tools instruction disables tool calls. Discovery opens an
available group on the next step, never changes an approval or owner boundary,
and unavailable optional integrations remain unavailable. The existing full
capabilities can still be requested; this is schema selection, not permission.
The UI labels discovery as checking available tools rather than claiming
execution. 28 focused agent tests and eight display tests passed; typecheck
passed. The discovery fixture exercises a real list tool after group selection,
and explicit configured mail/app/specialist schemas remain available.

The final real native Python installer/Next HTTP smoke reused private
fixture stores and the verified Qwen3 model. Fresh distinct synthetic owners
passed private-code registration, main assistant creation, cross-owner denial,
and owner-only usage/approval checks again. A normal first conversational turn
(only the small discovery tool) had **1,050 prompt tokens**, down from 4,738
(77.8% fewer) and 3,773 on the previous candidate. It streamed the correct
`ZIPBOT-FRESH-OK` in 89.37 seconds cold, persisted the assistant reply, reloaded
the conversation with no lingering stream, and counted exactly one local work
step. The next requested `list_routines` task called the real local tool and
received `ok=true,routines=[]`; the second model reply finished in 78.73 seconds
across two requests with 1,116 and 1,155 prompt tokens. PostgreSQL confirmed no
routine creation or mutation. No external action, provider signup, key or card
was used; the private local processes were stopped. These are functional CPU
smoke results, not a production speed guarantee, and the Docker/macOS paths,
real free-provider consent and clean full regression remain separate gates.

## Full regression and on-device storage boundary

Source: `2dafcf07` (2026-12-24). Clean checkout, pinned Node 26.15.0 and
pnpm 12.29.0, frozen lockfile install with lifecycle scripts disabled,
avatar build and Prisma client generation. No inference process or source
changes competed with the final regression run.

```sh
pnpm exec vitest run --maxWorkers=2 --testTimeout=30000 --reporter=verbose
python -B -m unittest discover -s tools/instabox -p 'test_*.py'
pnpm exec tsc --noEmit
```

- 257 passed test files, two skipped; **1,634 passed tests, four skipped,
  zero failures**, elapsed 818.77 seconds on this cloud VM. The opt-in
  live local model test and three real PostgreSQL migration integration
  cases were skipped in this run; the preceding native installer smoke
  exercised real PostgreSQL, Redis and Qwen3 separately.
- 43 Python installer/worker tests passed; app typecheck passed. The
  tests cover local selection, private registration, authorization,
  approval binding, idempotency, budgets, and inherited fixture behavior.
  This is not proof that live third-party integrations are enabled.
- On-device mode now requires plain loopback-only store URLs with no
  query or fragment options. Validation occurs before wizard migration,
  in server environment validation, and at Prisma migration/model
  boundaries. Synthetic regression tests reject driver-specific
  transport overrides without accessing an external server.
- Protected preview `b0d6142` reached READY; remote build completed in
  23 seconds. No public production deployment or database migration was
  added. Fresh browser readback was unavailable because the existing
  browser connection timed out; prior protected UI evidence is separate.

Official npm audit on the unchanged frozen lock reported 40 advisory
records (26 high, 11 moderate, 3 low, no critical); all reported dependency
paths were in the installer CLI, none in the app-root runtime dependency
paths. Latest Vercel CLI 69.10.0 still uses transitive
`@vercel/node@44.0.0` (undici 5), `@vercel/fun@1.3.6` and
`@vercel/container@39.0.1` (tar 7). Existing compatible overrides are
retained; no forced incompatible major versions or claim of zero
vulnerabilities. Supplier remediation or tested CLI isolation remains
an installer release gate. Real free-account provider consent/inference
and signed/notarized Mac packaging remain unverified.

## Native Mac packaging and isolated local dependencies (2026-12-24)

Standard free public macOS 15 runner [51691242314](https://github.com/crudeamericana/totalbot/actions/runs/51691242314)
compiled universal SwiftUI, ran the pinned Node/pnpm executables on Apple Silicon,
created, ad-hoc signed, verified and mounted a real development DMG; exact
source staging/reopen succeeded. Twenty-two portable tests passed (one Linux-only
test skipped). No signed public distribution, upload, live first reply, or
upgrade with actual Mac database history was asserted.

A clean local filtered install with pinned pnpm 12.29.0 selected only two of
three workspace projects (app and avatar); neither the Vercel CLI nor its support
package was linked or present in the virtual store. Avatar build, Prisma client
generation, separate app typecheck, and 35 focused TypeScript tests passed.
The installer now uses that exact frozen, scripts-disabled filter locally.
The CLI keeps its own typecheck in the developer full-check script; cloud
installation still retains the reviewed existing CLI. This isolates the earlier
CLI-only advisory exposure from fresh local installs; it does not repair the
supplier's cloud-CLI advisories.

Native first run now checks Docker and the measured model fit before downloading
the optional private Ollama CLI. The official 0.40.25 archive checksum and
55 extracted file/link entries are pinned; archive layout and modified-cache
denial were tested. The package retains Python and Docker prerequisites rather
than silently installing system software. The same-schema upgrade fixture
keeps the exact private Docker store identity and prior workspace, and rejects
schema drift; no live database restore proof is claimed.

Follow-up standard Intel Mac runner [51692179877](https://github.com/crudeamericana/totalbot/actions/runs/51692179877)
also passed the current native universal build, ad hoc signatures, DMG mount,
x64 bundled Node/pnpm execution, archive staging/reopen, app-only frozen install
and app typecheck. Twenty-five portable Mac tests passed and the one
Linux-only test was skipped. It downloaded, verified, and actually started the
private official Ollama 0.40.25 runtime. The measured runner had 14 GiB RAM,
9.4 GiB available, and four Intel CPU cores. The reviewed Qwen3 4B model
completed a real streamed ZipBot adapter reply and synthetic tool round trip
in 73.892 seconds. No model account, paid inference, external app action,
customer database or public artifact was involved. This is actual Mac local
inference, not a complete Mac app/managed Docker first-reply or existing chat
history upgrade. The normal Mac installation still requires Python and a local
Docker engine; PostgreSQL/pgvector and Redis are provisioned by the wizard.

## Native self-contained Mac candidate (2026-12-24)

The native package now builds its own pinned PostgreSQL 17.12/pgvector
0.8.7 and Valkey 8.1.13 from official source, bundles standalone CPython
3.13.18 as well as Node/pnpm, retains upstream licenses, and uses private
native storage outside the versioned workspace. Legacy Docker-based
installations retain their original volume identity. No system installer,
administrator access, shared database or payment-card setup is performed
for a new native install. The universal launcher is packaged with the
matching host-architecture stores.

[Apple Silicon native runtime verification](https://github.com/crudeamericana/totalbot/actions/runs/51699108599)
passed real compilation, relocation, authenticated PostgreSQL/pgvector and
Valkey startup, shutdown and reopening persisted fixture history. The first
build had failed closed at a normalized /var library path; relocation was
corrected before the successful retry.

[Apple Silicon native package verification](https://github.com/crudeamericana/totalbot/actions/runs/51700637539)
passed actual ad hoc signed DMG build/mount, bundled runtime execution,
local dependency install, native store startup and migration, private
synthetic account registration, first assistant creation, and the official
OpenRouter authorization redirect. No actual provider consent, token exchange,
signup or inference was performed on that free-mode test. The native store
lifecycle/history smoke passed again. The local-model Intel full-app smoke
is separate, not inferred from this free-entry test.

Linux checks: 33 portable native packaging/store/upgrade/runtime tests,
43 existing Python installer tests, app typecheck and 33 focused TS tests
passed; the new actual-native-store TS test skipped without its explicit
fixture flag. Source updates preserve the native store identity; any
schema-changing upgrade is refused until a verified backup/migration path
exists. Local automatic durable routine scheduling is still distinct from
the existing hosted Vercel queue; no claim of local automatic scheduling.


[Standard Intel native full-app run](https://github.com/crudeamericana/totalbot/actions/runs/51699752563)
successfully built and mounted its architecture-specific development DMG,
launched its packaged local stores, downloaded and verified Ollama/Qwen3,
and completed the actual app's private registration and Qwen first reply.
The exact reply was persisted to PostgreSQL; another owner could not read
the thread. A live integration test exercised Valkey authenticated locks,
compare/release, expiry, the real local routine tick/run seam, duplicate
dispatch denial, actual model inference and one durable PostgreSQL Run
(19.381 seconds). That workflow failed at the next compatible package update;
the first run did not capture the diagnostic. No successful chat-history
upgrade is inferred from this partial run.

The follow-up candidate keeps new native model caches outside the versioned
workspace, checks initialized native storage before starting (missing store
files are an error, not a fresh history), supplies the packaged CPython
CA trust bundle, and records bounded update diagnostics in its synthetic
smoke. The actual source-staging/upgrade launcher passed a portable fixture
that retained the external store, model cache and previous source backup.
Real macOS upgrade verification remains distinct from these portable checks.


[Successful Intel native full-app rerun](https://github.com/crudeamericana/totalbot/actions/runs/51702292936)
at branch commit `ac7f21d7a033897831c48cf7c581b7215ff00810` completed the actual architecture-specific
development DMG build, private native store lifecycle, exact first Qwen reply,
cross-owner chat rejection and live Valkey/routine dispatch test (1 passed,
27.36s). The actual compatible source-update entry point retained the same
signed-in owner, assistant, exact first reply, native store identity, persisted
queue fixture and model-cache inode. Restart and final supervised stop
passed; all private service ports closed. The earlier failed upgrade was
not counted as a pass. This confirms the same-schema simulated-version-bump
path, not a schema-changing migration or automatic local scheduler. The
separate ARM follow-up was cancelled before runner execution; its prior
native build/free-entry proof remains valid. No external provider signup,
paid inference or actual customer data was used. Public Developer ID
signing/notarization, fresh-user Gatekeeper/UI proof and authorized live
free-provider token exchange/inference remain separate release gates.


## Automatic local routine verification
The local node runtime starts its own bounded scheduler only when the
launcher explicitly selects local mode and both Postgres and Redis are
loopback addresses. No HTTP scheduler endpoint or background OS daemon is
added. The transactional PostgreSQL outbox atomically records each claim,
persists pending dispatches, retries only an explicit busy result, and
marks ambiguous expired leases interrupted without replay. The existing
agent run path still applies exact owner approvals and model usage limits.
Hosted queues do not dispatch in local mode. Local routines pause when the
app is closed; they are not an always-on service. The additive migration
preserves the prior schema; old development-package schema-changing updates
remain refused until verified backup/migration is provided.

Card-free OAuth: official OpenRouter PKCE supports both localhost and HTTPS
callback URLs and echoes one-time state. The callback is bound to the
same owner, session and configured origin; exchange responses are now
bounded while being read (including oversized streamed responses).
Free requests are constrained to the zero-price route and never fall back
to a paid model; the actual account consent/exchange is not performed
by automated tests. The user-controlled acceptance step is Quick Start
→ Connect free AI in ZipBot, sign in to an existing/free OpenRouter
account, authorize the new key, return and send a harmless test message.
No password or API key is shared with a tester.

Public signing: the release-only gate requires the existing signing
identity and notary profile, bundled runtime, an explicit accepted
notary response, stapler validation and Gatekeeper disk-image assessment.
The portable tests mock acceptance and rejection; no live Apple account
work occurred.


[Actual native automatic scheduler test](https://github.com/crudeamericana/totalbot/actions/runs/51732003634)
passed on a standard Intel macOS runner. It built/mounted the actual
development DMG, started its pinned PostgreSQL and Valkey, registered a
synthetic owner, ran real local Qwen inference, and rejected another
owner's access. The real web process then automatically claimed a due
routine and persisted a completed local outbox receipt and one successful
Run; the test waited for that receipt rather than invoking the scheduling
seam. Actual Valkey locks and duplicate dispatch denial passed (46.82s).
The same-schema package update retained the exact first reply, signed-in
owner and assistant; clean shutdown passed. The runtime behavior was
tested on the branch candidate; the final source additionally shares
its local-only eligibility policy with Activity and uses the validated
environment. No paid API, third-party consent, or customer data was used.

Seven focused SQL/policy tests verify enqueue, rollback, safe busy retry,
ambiguous lease recovery, disabled/deleted routines, old routine/run
preservation on migration, and hosted/remote-store denial. An additive
migration is not a verified native schema-changing backup/restore path;
the package rightly refuses such upgrades. The only Mac upgrade proven
live is the same-schema compatible update; no automatic local routine
runs while the app is closed.

The existing optional Vercel CLI 69.2.0 has 40 upstream advisories (26 high,
11 moderate, 3 low). A disposable update to the latest official 69.10.0
had identical counts and churned its lockfile, so it was not adopted.
The native app's filtered install excludes this optional CLI.


Final complete-dependency regression on the application snapshot: 1,639
passed, 5 skipped (optional live gates), 3 timed out in the in-memory
Postgres memory-file fixture under concurrent load. A single-worker
retry reproduced one initialization timeout. The fixture now performs
its slow isolated database creation in a bounded beforeEach hook and
always closes in afterEach, leaving the original five-second assertions
unchanged. All three passed on the corrected fixture and app typecheck
passed. Thus all 1,642 non-skipped assertions have passed across the
full run and targeted rerun; this is not a single all-green run.

The isolated hosted preview [09b61665](https://github.com/crudeamericana/totalbot/commit/09b61665257358f4d2292b6410214b5403dd7132)
was READY with 13 migrations/no pending and successful Next build.
Protected SSO remains enabled for all deployments. Protected fetches of
the home, model, and Activity paths returned the branded login screen;
an unauthenticated session lookup returned null. No production promotion
or real external provider consent occurred. Actual native owner/chat/
routine/upgrade coverage is the separate linked Mac proof.


## Native reviewed schema-changing migration verification
The new candidate recognizes only the exact 12→13 native schema transition
and migrates a hash-verified restored copy, never the original database.
The private recovery journal, portable checksum/allowlist and four
directory-rename failure tests pass. Unknown schemas and Docker/custom
storage remain refused.

Independent real Linux storage proof: pinned official PostgreSQL17.12,
pgvector0.8.7 and Valkey8.1.13 built from verified archives. Actual Prisma
applied the old 12 migrations to a disposable native database with
synthetic owner, assistant, conversation, routine and run records. The
actual updater restored a private copied database/queue on separate
loopback ports, compared the original migration ledger and all public
application table fingerprints, applied migration 0013, retained the
original storage byte-for-byte, and restarted the migrated database with
13 migrations, unchanged synthetic chat and run records and empty new
outbox. No local customer data or paid services were involved. This is
real native storage proof with synthetic history, not the separate real
Mac local model conversation proof.


The real Linux negative test deliberately returned a mismatching synthetic
post-migration table fingerprint. Activation was refused before journal or
rename; the original store's physical manifest was unchanged and its actual
12-migration database reopened with the exact synthetic conversation. The
portable swap tests additionally inject failure at each of the four
renames and check journal recovery restores the original source and store.
The reproducible actual-storage fixture is
`packaging/macos/smoke_native_migration_linux.py` (explicit private pinned
runtime, previous commit fetched, disposable fixture only; optional
`--inject-mismatch` fault path).


[Actual Intel Mac native schema-upgrade verification](https://github.com/crudeamericana/totalbot/actions/runs/51736191521)
at candidate commit `0c63ad8d4a84d3b0f57556bf22bfcd3835d392a3` passed. The initial workflow stopped at
a pre-existing synthetic loopback readiness fixture, before any migration;
the fixture was hardened to wait for the exact readiness request and
reran successfully. The retry completed the actual new development DMG
build and mount, used the exact prior cc14b7cf4b780ac9444efd83822359d1f4110211
source archive/launcher with the same pinned native runtime, downloaded
and verified the actual Qwen local model, registered a synthetic owner,
received an exact real local chat reply and verified all 12 prior
migrations. The actual new Update entry point restored and migrated its
own private copy, with no original database writes. After restart the
same signed-in owner, assistant, exact stored reply, model cache inode,
persistent Valkey key and 13 migrations were verified; the untouched
original native backup matched its pre-migration physical manifest.
All private service ports closed. Forty-three portable Mac tests passed
and one Linux-only test was skipped. This verifies the specific reviewed
12→13 migration and same database runtime; arbitrary schema changes,
other storage identities and major database-version upgrades remain
refused. No external provider account or paid inference was involved.


## Controlled Mac beta packages (2026-12-25)

Owner elected to defer Developer ID/notarization for beta testing.
No additional UI warnings or prompts were added; the normal macOS
security behavior remains unchanged. Exact product source
`6a1967d78f9fe653391668248b9796bf5a8dc131` was built on standard public macOS Intel 15
and Apple Silicon 26 hosts (native source deployment target macOS 14).
Both images were actually built, verified, mounted, checked for the
universal launcher, authentic pinned source and runtime versions, then
started using private temporary accounts/DBs. The Free AI mode returned
the real official OpenRouter authorization redirect without signing up,
exchanging tokens or calling paid inference. The compatible update
reopened the same assistant and conversation greeting; private stores
stopped. The earlier separate real local Qwen and schema-upgrade proof
remains documented above.

Intel artifact: [run 51751741655](https://github.com/crudeamericana/totalbot/actions/runs/51751741655),
artifact 17836027431, 205,012,264-byte archive, DMG 205,011,703
bytes, SHA-256
`6251eeb52c76dde54ad6bd57efe472c16dd80bbb2aaf2c8877d93f8359720c9e`.
Apple Silicon artifact: [run 51753834345](https://github.com/crudeamericana/totalbot/actions/runs/51753834345),
artifact 17836885231, 209,371,604-byte archive, DMG 209,371,035
bytes, SHA-256
`9c1acc23ac5924f56ea0804433d5b0b707e7a87190cb67173a02b1269668f8e2`.
The combined archive size is below the conservative 480 MB CI cap;
retention is one day. GitHub confirmed both uploads and unexpired
artifact records. The first Intel build had verified its DMG and source
archive but failed the architecture-readback command syntax, fixed
before the successful retry. The initial Apple Silicon macOS 15 jobs
were cancelled while queued by GitHub; the standard macOS 26 ARM job
succeeded. No public GitHub Release, website publication, Apple
enrollment, live provider account consent or paid service was created.
The user beta will verify the actual download on their own Mac;
provider consent is user-controlled and only necessary to try Free AI.

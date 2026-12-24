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

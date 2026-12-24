# Computer integration (development only)

The imported Botstack control plane is intact. This increment adds a bounded file
worker, owner-only approval and status page at `/computer`, and two
authenticated HTTP endpoints. It is not a production launch.

## Local checks

Use Node 26.15.0 and pnpm 12.29.0 (upstream requirements). Install locked
dependencies, generate Prisma, then run:

```sh
pnpm install --frozen-lockfile
DATABASE_URL=postgres://never-connected@localhost:1/test pnpm exec prisma generate
pnpm exec vitest run src/server/computer src/app/api/computer src/server/agent/run-bot-turn.test.ts src/server/agent/build-tools.test.ts
pnpm typecheck
cd tools/totalbot-spike && python -B -m unittest -v
```

The tests use the upstream PGlite test database, synthetic accounts, and loopback
HTTP. No cloud resources, live tool accounts or real customer data needed.

## Manual development flow (local isolated database)

Follow UPSTREAM.md for the control-plane dependencies and environment. Apply
the migrations only to an isolated test database. Sign into the development
app, open the account menu > Computer and create the one-use enrollment code.
Inject that code into the worker process as TOTALBOT_ENROLLMENT and specify a
private TOTALBOT_DEVICE_FILE outside the allowed workspace. On the worker:

```sh
python tools/totalbot-spike/next_worker.py http://127.0.0.1:3000 /path/to/test-workspace --enroll
python tools/totalbot-spike/next_worker.py http://127.0.0.1:3000 /path/to/test-workspace
```

The second command executes at most one authorized job. A direct bot chat can
prepare a file operation; owner reviews the exact payload in the Computer page,
then approves or rejects it. Status is durable. The worker uses HTTPS for
non-loopback origins and rejects redirects. It supports only bounded UTF-8 file
read/write and SHA-256, not commands, browser automation or external sends.

## Release gates, not implemented yet

- Production install/provisioning, provider account connections, real
  externally reachable worker, wake/snapshot/restore, service supervision,
  short-lived rotating device credentials and safe worker isolation.
- Signed file/object-storage artifacts, permanent measured budget/usage ledger,
  role roster, scoped app permissions and enforceable approval before all
  consequential external actions.
- Generic connected-app dispatch and arbitrary custom MCP registration now fail closed. Direct owner chat retains internal routine tools; automated turns cannot change management or memory tools. Connected-app actions require a future typed approval executor. Existing owner-authorized channel delivery remains.
- Dedicated sandbox for browser/screenshots/commands, job-specific scopes,
  tested cancellation and reliable completion/recovery. Current worker has no
  long-job loop; an expired lease fails closed rather than replaying a possible
  side effect. Cancellation does not undo a running file operation.
- Enrollment currently expires after 10 minutes; device expires after 24 hours.
  Owner-triggered re-enrollment revokes the old credential; automated renewal is not yet available. No secrets should
  appear in jobs, output, chat or logs.

This is an additive internal development increment, not an enterprise security
or reliability certification.

## Clean-start smoke

Run `pnpm exec vitest run src/server/computer/end-to-end.test.ts`. Uses synthetic Better Auth sessions, actual owner and worker HTTP route handlers, migrated PGlite, a temporary private workspace, and the actual Python bootstrap subprocess copied just as an installer would. Verifies cross-owner denial, exact approval, one-use enrollment, file write and durable result states. No real provider calls. Real Next deployment/auth and InstaBox must still be verified live.

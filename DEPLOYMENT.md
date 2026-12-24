# First internal Totalbot deployment

The repository includes the pinned Botstack source, bounded file worker, approval inbox, InstaBox setup and optional owner-dispatched wake. The clean-start smoke runs without cloud accounts. This is not a customer deployment.

## Local proof (no vendor credentials)

Use Node 26.15.0 / pnpm 12.29.0, install the committed lockfile and generate Prisma.
```sh
pnpm install --frozen-lockfile --ignore-scripts
DATABASE_URL=postgres://never-connected@localhost:1/test pnpm exec prisma generate
pnpm exec vitest run src/server/computer src/app/api/computer src/server/testing/migration-guard.test.ts
pnpm typecheck
python -B -m unittest discover -s tools/instabox -v
```
The end-to-end test uses the real HTTP handlers and Python bootstrap against an isolated PGlite database with synthetic authenticated users.

## Provider prerequisites (operator-authorized only)

Use the [first-run wizard](ONBOARDING.md) for the recommended account-first flow. The following manual checklist is an alternative, not a requirement to create a project first.

1. Import this repository into an internal Vercel project. Confirm project/runtime plan supports the upstream Node 26 requirement, Vercel queue/schedule beta configuration, and build limits. Do not select a paid plan or integration without reviewing charges.
2. Provision dedicated **test** Postgres and Redis databases. The upstream build runs migrations, so never connect a shared/customer database for the initial test.
3. Configure server secrets through Vercel: `DATABASE_URL`, optionally unpooled migration URL `DATABASE_URL_UNPOOLED`, `REDIS_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ZIPBOT_SIGNUP_CODE`, and `ZIPBOT_MODEL_MODE=openrouter_free` for default no-card inference. Composio is optional, as is Gateway/BYOK. Review the selected model and spend cap before using chat. Optional Slack/Photon integrations are not prerequisites for the computer smoke.
4. Deploy internal only. Create the intended owner account. In Computer, create an enrollment code. Use an already-authorized Linux InstaBox VM or explicitly create one only after plan/cost review. Follow [INSTABOX.md](INSTABOX.md), first dry-run and then apply. Verify heartbeat in the owner dashboard.
5. Ask your bot for a harmless test workspace file; approve exact payload in Computer. Run the worker window. Verify the same owner sees the succeeded event and hash; another owner must not see it. Test re-enrollment and disable on the test machine before any pilot.
6. Optional: configure the owner-scoped provider credential and machine ID described in INSTABOX.md, then test owner-confirmed wake. Do not turn off idle pause.

## Release gates

- Generic connected-app runtime intentionally fails closed: do not claim external app execution until typed approval and scoped execution are implemented. Existing connection management is retained.
- Browser operation is not enabled in the worker. The local Chrome runtime was unavailable and the headless binary download was blocked; verify browser isolation and draft/approval behavior before enabling it.
- Automated provisioning, customer roster and cross-user permissions, signed artifact storage/backup, measured usage budgets, unattended recovery and external action approval/verification are not yet customer-ready.
- No actual cloud deployment, real credentials, provider usage or billing was tested here. Do not expose a customer deployment before those gates pass.

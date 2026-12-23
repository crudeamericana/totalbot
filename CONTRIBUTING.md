# Contributing to Botstack

Thanks for helping with Botstack. This guide covers setup, the commands, where code lives and the conventions a pull request is reviewed against. Botstack is two things in one repo:

- **The app** (repo root): a Next.js 16 app where each person creates AI bots that chat on the web and in Slack, Telegram and iMessage, use tools through Composio and remember across conversations. Built on create-t3-app: tRPC, Prisma 7, Better Auth, AI SDK.
- **The CLI** (`cli/`): `create-botstack`, which copies the app, prunes the options a person did not pick and deploys it to Vercel.

Rules marked **(lint)** are enforced by `oxlint` with the custom rules in `tools/lint/botstack/`. Fix the code; never disable a rule.

## Setup

- Node.js 26.15.0 or later (`.nvmrc`) and pnpm 12 (`corepack enable`).
- `pnpm install` installs both workspaces, generates the Prisma client into `src/generated/prisma/` and builds `packages/open-bot-avatar`.
- To run the app: `cp .env.example .env` and fill it in (`src/env.js` says what each variable needs), start Postgres (`./start-database.sh`) and Redis, then `pnpm db:migrate` and `pnpm dev`.
- Tests need neither Postgres nor Redis.

## Commands

| Command                                          | What it does                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| `pnpm check`                                     | Lint, Prettier, typecheck, tests and knip, as CI runs them           |
| `pnpm test`                                      | Vitest, for the app and the CLI                                      |
| `pnpm format`                                    | Rewrite files with Prettier                                          |
| `pnpm db:generate --create-only --name <change>` | Write a migration after changing `prisma/schema.prisma`              |
| `node cli/scripts/prune-matrix.ts`               | Print every option selection the CLI can prune to                    |
| `node cli/scripts/check-pruned.ts '<selection>'` | Prune a copy for one selection and run its install, checks and build |

## Layout

| Path                        | What                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/app/`                  | Pages and the few route handlers (auth, tRPC, chat stream, webhooks, schedules, queues)        |
| `src/server/api/routers/`   | tRPC routers, one procedure per file                                                           |
| `src/server/<domain>/`      | Server logic shared across routers (agent, bots, channels, routines, triggers, memory)         |
| `src/modules/<kind>/<id>/`  | Optional capabilities the CLI can prune: channels and memory presets                           |
| `src/design-system/`        | Tokens and UI components; read its `INDEX.md` before building UI                               |
| `src/trpc/`                 | tRPC client (`~/trpc/react`) and server helpers (`~/trpc/server`)                              |
| `prisma/`                   | Schema and committed migrations                                                                |
| `cli/src/`                  | The CLI: answers, preflight checks, setup steps and the prune engine                           |
| `cli/scripts/`              | The prune matrix CI runs                                                                       |
| `tools/lint/botstack/`      | The custom lint rules                                                                          |
| `packages/open-bot-avatar/` | A third-party MIT library kept as source; lint, Prettier, knip and the app's typecheck skip it |

## Conventions

**Types**

- Zod schemas are the contracts: infer types from Zod, Prisma or tRPC instead of writing them by hand.
- No `any` **(lint)**, no non-null `!` **(lint)**, no `as` except `as const` **(lint)**. Parse untrusted data with Zod or use `satisfies`.
- Env vars only through `src/env.js` or a module's own `env.ts`, never `process.env` **(lint)**. `cli/` reads its own process env and is exempt.
- Type-only imports use `import type` **(lint)**.

**Where logic lives**

- Every app operation is a tRPC procedure: `routers/<router>/<procedure>.ts` with `<procedure>.schema.ts` **(lint)** and `<procedure>.test.ts` **(lint)**. A router's `index.ts` only composes.
- A `route.ts` verifies, parses and calls one `~/server/<domain>` function; it never imports Prisma or Composio **(lint)**.
- Client code never `fetch`es the app's own API **(lint)**: it calls procedures through `useTRPC()`. A `"use client"` file never imports `~/server/*` (except `~/server/better-auth/client` and `.schema` files) or `~/modules/*` **(lint)**. No `useEffect` for fetching or syncing.
- Procedures that need a signed-in caller use `protectedProcedure` and scope every query by `ctx.session.user.id`.
- Server files start with `import "server-only"` and log through `log` from `~/server/clients/log`.
- Secrets (tokens, connect links) never reach the model or logs.

**Files and names**

- One component per file **(lint)**, kebab-case file names **(lint)**, named exports except Next.js special files **(lint)**, `const` only **(lint)**, no `src/lib` **(lint)**.
- At most 300 lines and 6 functions per file **(lint, warn)**. Private helpers go in a co-located `_utils/`.
- Names are spelled out and stay the same across layers (`bots.create` → `create.ts` → `createBotOutput`).
- Comments say why, never what, in at most 3 lines per block **(lint)**.

**Errors**

- Error classes live in a co-located `errors.ts` **(lint)**, extend `BotstackError`, and carry a `_tag` and a `userMessage` **(lint)**: what happened and what to do, with no stack traces, provider text, ids or secrets.
- Never interpolate a caught error into a client message **(lint)**. `toTRPCError` maps errors at the boundary; the client shows `error.data.userMessage`.
- Failures are never silent: a failed run records a human `Run.error`, a channel always replies, and the web app shows a toast or an inline error.
- The CLI throws `SetupError`s (`userMessage`, `why`, `fix`), never raw errors **(lint)**, and only `cli/bin/create-botstack.ts` calls `process.exit`.

**UI**

- Build from `src/design-system/` and follow its `README.md`. Import components by path (`~/design-system/components/<file>`) and icons from `~/design-system/icons`.
- The design system holds only what the app uses: knip fails on an unused component, export or icon. Add one in the change that first uses it.
- Colors come from design-system tokens, never palette classes, hex or `dark:` **(lint)**. Motion values come from `src/styles/motion.ts` **(lint)**.
- Forms use react-hook-form with `zodResolver` and the co-located schema.

**Database**

- Change `prisma/schema.prisma`, run `pnpm db:generate --create-only --name <change>` against a local Postgres and review the SQL. Never `db push`, and never edit a committed migration.
- Some indexes are hand-appended SQL that Prisma cannot model. `src/server/testing/migration-guard.test.ts` fails if a new migration drops one: delete that `DROP INDEX` from the generated SQL.
- Better Memory's models sit between the `bettermemory:start` and `bettermemory:end` markers; regenerate them with `pnpm memory:generate`.

## Adding a channel or memory preset

An optional capability is a module in `src/modules/<kind>/<id>/` that implements `src/modules/<kind>/types.ts`.

1. Add the folder with the implementation (`channel.ts` or `preset.ts`) and its test.
2. Add `module.json` (`{ id, kind, packages, env }`), listing only the packages and env vars the module uses. A test checks the packages are in `package.json`.
3. If it reads env vars, add `env.ts` built with `createEnv` (exporting `envSchema` and `env`), and add the same variables to `.env.example` between `# @module <id>` and `# @end <id>`, in `module.json` order. Tests check both.
4. Register it in `src/modules/<kind>/index.template.ts` and `index.ts`. Nothing outside a module imports inside it except that registry **(lint)**, and a module never imports a sibling **(lint)**.
5. For a channel, add its setup under `cli/src/steps/channels/`.
6. Run `pnpm check` and the prune matrix: every pruned combination must pass knip.

Pruning deletes unchosen module folders and `cli/`, regenerates each registry from its `index.template.ts`, and otherwise edits only the `@module` blocks in `package.json`, `.env.example`, `pnpm-workspace.yaml`, `knip.jsonc` and `src/server/api/root.ts`. Root configs name `cli/` only inside an `@module cli` block, so a generated app carries no reference to it. `cli/src/prune/fill-registry-template.ts` and `module-manifest.ts` are byte-identical copies of the ones in `src/modules/` (a test enforces it): change both together.

## Tests

- Vitest runs every `*.test.ts` under `src/`, `cli/src/`, `cli/scripts/` and `tools/`.
- Procedure tests call `createTestCaller({ db, userId })` on a `createTestDb()` database: in-memory PGlite with pgvector and the committed migrations. Call `reset()` between tests and `close()` after.
- Rate limits and the bot lock take `createFakeRedis()` from `~/server/testing/fake-redis`.
- Prune tests run on a temp copy of `cli/src/prune/__fixtures__/template/`, a miniature app that lint, typecheck and knip skip.
- Every new failure path gets user-facing copy and a test.

## Pull requests

`pnpm check` and the prune matrix pass, and the description says how you verified the change.

## Releasing

`create-botstack` is published to npm by hand. The CLI downloads its template from the git tag `v<version>`, so the tag and the npm version always match.

1. Bump `version` in `cli/package.json` in a pull request and merge it.
2. From an up-to-date `main`: `git tag v<version> && git push origin v<version>`.
3. `pnpm -C cli build`, then `npm publish --access public` from `cli/` (`prepublishOnly` builds again).

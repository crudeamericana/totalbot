import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { defaultSteps } from "./default-steps.ts";
import type { SetupContext } from "./setup-context.ts";
import { recordAccounts } from "./state/record-accounts.ts";
import { loadSetupState, saveAnswers } from "./state/setup-state.ts";
import {
  json,
  stubGithub as stubFetch,
} from "./steps/github/github-test-helpers.ts";
import {
  envEntry,
  fakeVercelEnv,
  type FakeEnvEntry,
} from "./steps/env/fake-vercel-env.ts";
import { team } from "./steps/vercel/vercel-test-helpers.ts";

vi.mock("./clis/machine.ts", async () => ({
  realMachine: (
    await import("./clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

const migrate = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./steps/migrate/migrate.ts", () => ({ migrate }));
const download = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./steps/download/download.ts", () => ({ download }));

afterEach(() => vi.unstubAllGlobals());

const answers: Answers = {
  ...publicAnswersFixture,
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const tempDir = () => mkdtempSync(join(tmpdir(), "botstack-steps-"));

describe("default steps under --yes", () => {
  const ctxFor = (): SetupContext => ({
    args: parseArgs(["--yes"]),
    env: {},
    prompt: yesPrompt,
    cwd: tempDir(),
    template: "v0.0.0",
    dir: tempDir(),
    answers,
    channelEnv: {},
    channelExistingEnv: {},
    channelExistingEnvNames: new Set(),
    stale: false,
    log: {
      path: "/tmp/run.log",
      write: () => undefined,
      registerSecret: () => undefined,
      secrets: [],
      info: () => undefined,
    },
    info: () => undefined,
    openLog: () => undefined,
  });
  const tokens = {
    GITHUB_TOKEN: "ghp_test",
    VERCEL_TOKEN: "vcp_test",
    VERCEL_TEAM_ID: "team_1",
  };
  const signInApis = (repoStatus: number) =>
    stubFetch((call) => {
      const { pathname } = new URL(call.url);
      if (pathname === "/user")
        return new Response(JSON.stringify({ login: "octo" }), {
          headers: { "x-oauth-scopes": "repo" },
        });
      if (pathname === "/v2/teams/team_1") return json(team());
      if (pathname === "/repos/octo/my-bot")
        return json({ full_name: "octo/my-bot" }, { status: repoStatus });
      return undefined;
    });

  it("on resume saves a store switched to an existing URL, so later runs keep it", async () => {
    stubFetch(() => undefined);
    const ctx = {
      ...ctxFor(),
      args: parseArgs(["resume", "--yes"]),
      env: { BOTSTACK_DATABASE_URL: "postgres://me:pw@db.example.com/bot" },
    };
    await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
    await defaultSteps.preflight(ctx);
    expect(ctx.answers?.database).toEqual({
      kind: "existing",
      url: "postgres://me:pw@db.example.com/bot",
    });
    expect(
      (await loadSetupState(ctx.dir ?? "", "preflight"))?.answers.database,
    ).toEqual({ kind: "existing" });
  });

  it("refuses to start a new setup over one in progress, pointing at resume", async () => {
    const ctx = { ...ctxFor(), env: { BOTSTACK_PROJECT_NAME: "my-bot" } };
    await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
    expect(
      await defaultSteps.preflight(ctx).catch((c: Error) => c),
    ).toMatchObject({
      _tag: "SetupError",
      userMessage: expect.stringContaining("already in progress"),
      nextCommand: "resume",
    });
  });

  it("stops under --yes with the sign-in command when the GitHub CLI is signed out", async () => {
    stubFetch((call) =>
      new URL(call.url).pathname === "/user"
        ? new Response("{}", { status: 401 })
        : undefined,
    );
    expect(
      await defaultSteps.signIn(ctxFor()).catch((c: Error) => c),
    ).toMatchObject({
      _tag: "SetupError",
      step: "signIn",
      userMessage: "You're not signed in to the GitHub CLI",
      fix: expect.stringContaining("gh auth login"),
    });
  });

  it("signs in, then checks the names with the signed-in login before anything is created", async () => {
    const calls = signInApis(200);
    const error = await defaultSteps
      .signIn({ ...ctxFor(), env: tokens })
      .catch((c: Error) => c);
    expect(error).toMatchObject({
      _tag: "SetupError",
      userMessage: "A repository named my-bot already exists on GitHub",
    });
    expect(calls.some((c) => c.url.includes("/v9/projects/my-bot"))).toBe(true);
  });

  it("hands the signed-in accounts on, with no token anywhere", async () => {
    signInApis(404);
    const ctx = { ...ctxFor(), env: tokens };
    await defaultSteps.signIn(ctx);
    expect(ctx.signIn).toMatchObject({
      github: { gh: "gh", login: "octo" },
      vercel: { teamId: "team_1", teamSlug: "octo" },
    });
    expect(JSON.stringify(ctx.signIn)).not.toMatch(/ghp_|vcp_/);
  });

  it("on resume refuses a different GitHub account than the one that started the setup", async () => {
    signInApis(404);
    const ctx = { ...ctxFor(), env: tokens };
    await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
    await recordAccounts(ctx.dir ?? "", {
      githubLogin: "someone-else",
      vercelTeamId: "team_1",
    });
    expect(await defaultSteps.signIn(ctx).catch((c: Error) => c)).toMatchObject(
      {
        _tag: "SetupError",
        why: expect.stringMatching(/someone-else.*octo/),
      },
    );
  });

  it("migrates over the database URL the user gave", async () => {
    const log = {
      path: "/tmp/run.log",
      write: () => undefined,
      registerSecret: () => undefined,
      secrets: [],
      info: () => undefined,
    };
    await defaultSteps.migrate({
      ...ctxFor(),
      log,
      stores: {
        migrationUrl: "postgres://u:p@direct/db",
        projectEnv: {},
      },
    });
    expect(migrate).toHaveBeenCalledWith(
      expect.objectContaining({ databaseUrl: "postgres://u:p@direct/db" }),
    );
  });

  it("leaves a Marketplace database to the build's migration", async () => {
    const lines: string[] = [];
    await defaultSteps.migrate({
      ...ctxFor(),
      info: (line: string) => lines.push(line),
      stores: { migrationUrl: undefined, projectEnv: {} },
    });
    expect(migrate).not.toHaveBeenCalled();
    expect(lines).toEqual([
      "The Neon database is migrated by the Vercel build.",
    ]);
  });

  describe("env", () => {
    const vercel = {
      teamId: "team_1",
      teamSlug: "me",
      plan: "pro" as const,
      projectId: "prj_1",
      productionUrl: "https://my-bot.vercel.app",
      productionUrlConfirmed: true,
    };
    const stubEnvApi = (existing: FakeEnvEntry[]) =>
      stubFetch(fakeVercelEnv(existing).respond);
    const posted = (calls: { method: string; body?: string }[]) =>
      calls
        .filter((c) => c.method === "POST")
        .map((c) => JSON.parse(c.body ?? "{}").key);

    it("sets ctx.stale when a write changed a value", async () => {
      const calls = stubEnvApi([]);
      const ctx = {
        ...ctxFor(),
        vercel,
        stores: { migrationUrl: undefined, projectEnv: {} },
        keys: { COMPOSIO_API_KEY: "ck-1" },
      };
      await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
      await defaultSteps.env(ctx);
      expect(posted(calls)).toContain("COMPOSIO_API_KEY");
      expect(ctx.stale).toBe(true);
    });

    it("leaves ctx.stale unset when every value is already on Vercel", async () => {
      const first = stubEnvApi([]);
      const base = {
        ...ctxFor(),
        vercel,
        stores: { migrationUrl: undefined, projectEnv: {} },
        keys: { COMPOSIO_API_KEY: "ck-1" },
      };
      await saveAnswers(base.dir ?? "", publicAnswersFixture);
      await defaultSteps.env(base);
      const existing = first
        .filter((c) => c.method === "POST")
        .map((c) => JSON.parse(c.body ?? "{}"))
        .map((b) => envEntry(b.key, b.value));
      const calls = stubEnvApi(existing);
      const ctx = { ...base, stale: false };
      await defaultSteps.env(ctx);
      expect(posted(calls)).toEqual([]);
      expect(ctx.stale).toBe(false);
    });

    it("on a forced run with stores and keys skipped, posts no store or key variable and no new auth secret", async () => {
      const calls = stubEnvApi([
        envEntry("BETTER_AUTH_SECRET", "kept-secret-".padEnd(43, "x")),
        envEntry("BETTER_AUTH_URL", "https://my-bot.vercel.app"),
        envEntry("BOTSTACK_DEFAULT_MODEL", answers.defaultModel),
        envEntry("DATABASE_URL", "postgres://x"),
        envEntry("COMPOSIO_API_KEY", "ck-1"),
      ]);
      const ctx = {
        ...ctxFor(),
        vercel,
        stale: true,
        channelEnv: { TELEGRAM_BOT_TOKEN: "tg-1" },
      };
      await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
      await defaultSteps.env(ctx);
      expect(posted(calls)).toEqual(["TELEGRAM_BOT_TOKEN"]);
    });

    it("without a forced run, stops when stores did not run", async () => {
      stubEnvApi([]);
      const ctx = { ...ctxFor(), vercel };
      expect(await defaultSteps.env(ctx).catch((c: Error) => c)).toMatchObject({
        _tag: "SetupError",
      });
    });
  });

  it("refuses every prompt with a SetupError", async () => {
    for (const ask of [
      () => yesPrompt.password({ message: "Paste a token" }),
      () => yesPrompt.text({ message: "Name" }),
      () => yesPrompt.select({ message: "Pick", options: [] }),
      () => yesPrompt.multiselect({ message: "Pick", options: [] }),
    ])
      expect(await ask().catch((c: Error) => c)).toMatchObject({
        _tag: "SetupError",
      });
  });
});

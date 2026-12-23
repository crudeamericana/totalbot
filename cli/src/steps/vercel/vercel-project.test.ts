import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import { HttpStatusError } from "../../http/errors.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
  saveAnswers,
} from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  json,
  stubGithub as stubFetch,
  tempDir,
  type Call,
} from "../github/github-test-helpers.ts";
import { ensureVercelProject } from "./vercel-project.ts";
import { failure } from "./vercel-test-helpers.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

describe("ensureVercelProject", () => {
  const input = (dir: string) => ({
    dir,
    teamId: "team_1",
    name: "my-bot",
    repoFullName: "octo/my-bot",
    log: { info: () => {} },
  });
  const project = (overrides: object = {}) => ({
    id: "prj_1",
    name: "my-bot",
    link: { type: "github", org: "octo", repo: "my-bot" },
    ...overrides,
  });
  async function stateDir(status: "none" | "intended" | "created") {
    const dir = tempDir("botstack-vercel-state-");
    await saveAnswers(dir, publicAnswersFixture);
    if (status !== "none")
      await recordIntent(dir, "vercel", "vercelProject", "my-bot");
    if (status === "created")
      await recordCreated(dir, "vercel", "vercelProject", "my-bot", "prj_1");
    return dir;
  }
  const getOf = (call: Call) =>
    call.method === "GET" && call.url.includes("/v9/projects/my-bot");

  it("creates the project linked to the repo and records intent then id", async () => {
    const calls = stubFetch((call) =>
      call.method === "POST" ? json(project(), { status: 200 }) : undefined,
    );
    const dir = await stateDir("none");
    const result = await ensureVercelProject(input(dir));
    expect(result).toEqual({
      id: "prj_1",
      productionUrl: "https://my-bot.vercel.app",
      productionUrlConfirmed: false,
    });
    const post = calls.find((c) => c.method === "POST");
    expect(post?.url).toContain("/v11/projects?teamId=team_1");
    expect(JSON.parse(post?.body ?? "{}")).toEqual({
      name: "my-bot",
      framework: "nextjs",
      gitRepository: { type: "github", repo: "octo/my-bot" },
    });
    const state = await loadSetupState(dir, "vercel");
    expect(state?.resources).toMatchObject([
      { kind: "vercelProject", status: "created", id: "prj_1" },
    ]);
  });

  it("uses the production vercel.app domain Vercel assigned, which may not be <name>.vercel.app", async () => {
    const calls = stubFetch((call) => {
      if (call.method === "POST") return json(project());
      if (call.url.includes("/v9/projects/prj_1/domains"))
        return json({
          domains: [
            { name: "bot.example.com" },
            { name: "my-bot-git-dev-octo.vercel.app", gitBranch: "dev" },
            {
              name: "my-bot-old.vercel.app",
              redirect: "my-bot-a1b2.vercel.app",
            },
            { name: "my-bot-a1b2.vercel.app" },
          ],
        });
      return undefined;
    });
    const result = await ensureVercelProject(input(await stateDir("none")));
    expect(result).toMatchObject({
      productionUrl: "https://my-bot-a1b2.vercel.app",
      productionUrlConfirmed: true,
    });
    expect(calls.find((c) => c.url.includes("/domains"))?.url).toContain(
      "teamId=team_1",
    );
  });

  it("uses the team's custom domain when the project has no vercel.app domain, preferring a verified one", async () => {
    stubFetch((call) => {
      if (call.method === "POST") return json(project());
      if (call.url.includes("/v9/projects/prj_1/domains"))
        return json({
          domains: [
            { name: "my-bot-pending.preview.example.com", verified: false },
            {
              name: "my-bot-git-main.preview.example.com",
              gitBranch: "main",
              verified: true,
            },
            { name: "my-bot.preview.example.com", verified: true },
          ],
        });
      return undefined;
    });
    const result = await ensureVercelProject(input(await stateDir("none")));
    expect(result).toMatchObject({
      productionUrl: "https://my-bot.preview.example.com",
      productionUrlConfirmed: true,
    });
  });

  it("falls back to <name>.vercel.app, unconfirmed, while Vercel lists no domain", async () => {
    stubFetch((call) => {
      if (call.method === "POST") return json(project());
      if (call.url.includes("/domains")) return json({ domains: [] });
      return undefined;
    });
    const result = await ensureVercelProject(input(await stateDir("none")));
    expect(result).toMatchObject({
      productionUrl: "https://my-bot.vercel.app",
      productionUrlConfirmed: false,
    });
  });

  it("reuses an intended project found by name and creates nothing", async () => {
    const calls = stubFetch((call) =>
      getOf(call) ? json(project()) : undefined,
    );
    const dir = await stateDir("intended");
    const result = await ensureVercelProject(input(dir));
    expect(result.id).toBe("prj_1");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect((await loadSetupState(dir, "vercel"))?.resources[0]?.id).toBe(
      "prj_1",
    );
  });

  it("reuses a created project with the matching id", async () => {
    stubFetch((call) => (getOf(call) ? json(project()) : undefined));
    const result = await ensureVercelProject(input(await stateDir("created")));
    expect(result.id).toBe("prj_1");
  });

  it("refuses a same-named project that setup state doesn't record", async () => {
    stubFetch((call) => (getOf(call) ? json(project()) : undefined));
    const error = await failure(
      ensureVercelProject(input(await stateDir("none"))),
    );
    expect(error.userMessage).toContain("my-bot");
    expect(error.fix).toContain("BOTSTACK_PROJECT_NAME");
  });

  it("refuses to recreate a project setup recorded as created that Vercel no longer has", async () => {
    const calls = stubFetch(() => undefined);
    const error = await failure(
      ensureVercelProject(input(await stateDir("created"))),
    );
    expect(error).toMatchObject({
      step: "vercel",
      userMessage: "The Vercel project my-bot is gone",
    });
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("refuses a created record whose id differs", async () => {
    stubFetch((call) =>
      getOf(call) ? json(project({ id: "prj_other" })) : undefined,
    );
    const error = await failure(
      ensureVercelProject(input(await stateDir("created"))),
    );
    expect(error.fix).toContain("BOTSTACK_PROJECT_NAME");
  });

  it("refuses a reused project linked to a different repo", async () => {
    stubFetch((call) =>
      getOf(call)
        ? json(
            project({ link: { type: "github", org: "octo", repo: "other" } }),
          )
        : undefined,
    );
    const error = await failure(
      ensureVercelProject(input(await stateDir("intended"))),
    );
    expect(error.userMessage).toContain("octo/other");
  });

  it("keeps the raw body of any other failure in cause only", async () => {
    stubFetch((call) =>
      call.method === "POST"
        ? json(
            { error: { code: "forbidden", message: "SECRET-BODY" } },
            { status: 400 },
          )
        : undefined,
    );
    const error = await failure(
      ensureVercelProject(input(await stateDir("none"))),
    );
    expect(`${error.userMessage} ${error.why} ${error.fix}`).not.toContain(
      "SECRET-BODY",
    );
    expect(
      error.cause instanceof HttpStatusError ? error.cause.body : "",
    ).toContain("SECRET-BODY");
  });

  it("treats a 409 on create as a name that isn't ours", async () => {
    stubFetch((call) =>
      call.method === "POST" ? new Response("{}", { status: 409 }) : undefined,
    );
    const error = await failure(
      ensureVercelProject(input(await stateDir("none"))),
    );
    expect(error.fix).toContain("BOTSTACK_PROJECT_NAME");
  });
});

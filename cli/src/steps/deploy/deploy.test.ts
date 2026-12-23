import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSetupState, recordCreated } from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  fakeLog,
  json,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import {
  input,
  isPost,
  sequence,
  settle,
  stateDir,
  stub,
} from "./deploy-test-helpers.ts";
import { deploy } from "./deploy.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

beforeEach(() =>
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }),
);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  cleanTempDirs();
});

describe("deploy", () => {
  it("creates a production deployment from main and polls every 5 seconds until READY", async () => {
    const calls = stub(sequence(["BUILDING", "BUILDING", "READY"]));
    const dir = await stateDir();
    expect(await settle(deploy(input(dir)))).toEqual({
      deploymentId: "dpl_new",
      url: "https://my-bot.vercel.app",
    });
    const post = calls.find(isPost);
    expect(post?.url).toContain("/v13/deployments?teamId=team_1");
    expect(JSON.parse(post?.body ?? "{}")).toEqual({
      name: "my-bot",
      project: "prj_1",
      target: "production",
      gitSource: { type: "github", repoId: 42, ref: "main" },
    });
    expect(
      calls.filter((c) => c.url.includes("/v13/deployments/")),
    ).toHaveLength(3);
    expect((await loadSetupState(dir, "deploy"))?.resources).toMatchObject([
      { kind: "deployment", status: "created", id: "dpl_new" },
    ]);
  });

  it("says where to follow the build, each state it reaches, and every minute it stays there", async () => {
    stub(sequence([...Array.from({ length: 14 }, () => "BUILDING"), "READY"]));
    const dir = await stateDir();
    const { log, lines } = fakeLog();
    await settle(deploy({ ...input(dir), log }));
    expect(lines).toEqual([
      "Deploying to Vercel. The build takes a few minutes; follow it at https://vercel.com/octo/my-bot/dpl_new",
      "Vercel build: queued",
      "Vercel build: building",
      "Still building (1 min)",
      "Vercel build: ready",
    ]);
  });

  it("fails on ERROR with the inspect link, no body, and keeps migrate completed", async () => {
    stub((call) =>
      isPost(call)
        ? json({ id: "dpl_bad", readyState: "QUEUED" })
        : json({
            id: "dpl_bad",
            readyState: "ERROR",
            errorMessage: "DATABASE_URL=postgres://secret",
          }),
    );
    const dir = await stateDir();
    const error = await failure(settle(deploy(input(dir))));
    expect(error).toMatchObject({ step: "deploy" });
    expect(error.fix).toContain("https://vercel.com/octo/my-bot/dpl_bad");
    expect(error.fix).not.toContain("npx create-botstack");
    expect(
      JSON.stringify([error.userMessage, error.why, error.fix]),
    ).not.toContain("secret");
    expect((await loadSetupState(dir, "deploy"))?.completedSteps).toEqual([
      "migrate",
    ]);
  });

  it("fails on CANCELED too", async () => {
    stub(sequence(["CANCELED"]));
    const error = await failure(settle(deploy(input(await stateDir()))));
    expect(error.userMessage).toContain("canceled");
  });

  it("gives up after 15 minutes and names the deployment link", async () => {
    stub(sequence(["BUILDING"]));
    const error = await failure(settle(deploy(input(await stateDir()))));
    expect(error).toMatchObject({ step: "deploy" });
    expect(error.fix).toContain("https://vercel.com/octo/my-bot/dpl_new");
  });

  it("a resume after a failed deployment creates a new one", async () => {
    const calls = stub((call) =>
      isPost(call)
        ? json({ id: "dpl_new", readyState: "QUEUED" })
        : call.url.includes("dpl_failed")
          ? json({ id: "dpl_failed", readyState: "ERROR" })
          : json({ id: "dpl_new", readyState: "READY" }),
    );
    const dir = await stateDir("failed-id");
    await recordCreated(dir, "deploy", "deployment", "my-bot", "dpl_failed");
    expect((await settle(deploy(input(dir)))).deploymentId).toBe("dpl_new");
    expect(calls.filter(isPost)).toHaveLength(1);
    expect((await loadSetupState(dir, "deploy"))?.completedSteps).toEqual([
      "migrate",
    ]);
  });

  it("a resume while the recorded deployment is still building reuses it", async () => {
    const calls = stub((call) =>
      json({
        id: "dpl_live",
        readyState: call.url.includes("dpl_live") ? "READY" : "ERROR",
      }),
    );
    const dir = await stateDir("live-id");
    await recordCreated(dir, "deploy", "deployment", "my-bot", "dpl_live");
    expect((await settle(deploy(input(dir)))).deploymentId).toBe("dpl_live");
    expect(calls.filter(isPost)).toHaveLength(0);
  });

  it("names the status when Vercel refuses the create", async () => {
    stub(() => new Response("{}", { status: 400 }));
    const error = await failure(deploy(input(await stateDir())));
    expect(error.why).toContain("400");
  });
});

describe("deploy adoption and deleted deployments", () => {
  it("adopts an automatic production build that is already running, with no POST", async () => {
    const calls = stub(
      () => json({ id: "dpl_auto", readyState: "READY" }),
      [
        {
          uid: "dpl_old",
          state: "ERROR",
          created: 1,
          meta: { githubCommitRef: "main" },
        },
        {
          uid: "dpl_other",
          state: "BUILDING",
          created: 5,
          meta: { githubCommitRef: "dev" },
        },
        {
          uid: "dpl_auto",
          state: "BUILDING",
          created: 3,
          meta: { githubCommitRef: "main" },
        },
      ],
    );
    const dir = await stateDir();
    expect((await settle(deploy(input(dir)))).deploymentId).toBe("dpl_auto");
    expect(calls.filter(isPost)).toHaveLength(0);
    expect(calls.find((c) => c.url.includes("/v6/deployments"))?.url).toContain(
      "projectId=prj_1&teamId=team_1&target=production&limit=5",
    );
    expect((await loadSetupState(dir, "deploy"))?.resources).toMatchObject([
      { kind: "deployment", status: "created", id: "dpl_auto" },
    ]);
  });

  it("accepts a listed build with no meta", async () => {
    const calls = stub(
      () => json({ id: "dpl_nometa", readyState: "READY" }),
      [{ uid: "dpl_nometa", state: "QUEUED", created: 1 }],
    );
    expect((await settle(deploy(input(await stateDir())))).deploymentId).toBe(
      "dpl_nometa",
    );
    expect(calls.filter(isPost)).toHaveLength(0);
  });

  it("turns a refused listing into a setup error and creates nothing", async () => {
    const calls = stubFetch((call) =>
      call.url.includes("/v6/deployments")
        ? new Response("{}", { status: 403 })
        : sequence(["READY"])(call),
    );
    const error = await failure(settle(deploy(input(await stateDir()))));
    expect(error).toMatchObject({
      step: "deploy",
      userMessage: "Vercel wouldn't list the project's deployments",
      why: expect.stringContaining("403"),
    });
    expect(error.cause).toBeUndefined();
    expect(calls.filter(isPost)).toHaveLength(0);
  });

  it("creates one when nothing listed qualifies", async () => {
    const calls = stub(sequence(["READY"]), [
      { uid: "dpl_x", state: "ERROR", created: 1 },
    ]);
    await settle(deploy(input(await stateDir())));
    expect(calls.filter(isPost)).toHaveLength(1);
  });

  it("treats a DELETED recorded deployment as failed and creates a new one", async () => {
    const calls = stub((call) =>
      isPost(call)
        ? json({ id: "dpl_new", readyState: "READY" })
        : json({ id: "dpl_gone", readyState: "DELETED" }),
    );
    const dir = await stateDir("failed-id");
    await recordCreated(dir, "deploy", "deployment", "my-bot", "dpl_gone");
    expect((await settle(deploy(input(dir)))).deploymentId).toBe("dpl_new");
    expect(calls.filter(isPost)).toHaveLength(1);
  });

  it("fails when the polled deployment becomes DELETED", async () => {
    stub(sequence(["DELETED"]));
    const error = await failure(settle(deploy(input(await stateDir()))));
    expect(error).toMatchObject({ step: "deploy" });
  });

  it("creates a new deployment when the recorded id is 404", async () => {
    const calls = stub((call) =>
      isPost(call)
        ? json({ id: "dpl_new", readyState: "READY" })
        : new Response("{}", { status: 404 }),
    );
    const dir = await stateDir("failed-id");
    await recordCreated(dir, "deploy", "deployment", "my-bot", "dpl_404");
    expect((await settle(deploy(input(dir)))).deploymentId).toBe("dpl_new");
    expect(calls.filter(isPost)).toHaveLength(1);
  });
});

describe("deploy", () => {
  it("says how to restore GitHub access when Vercel can no longer read the repo", async () => {
    stub((call) =>
      isPost(call)
        ? json(
            {
              error: {
                code: "invalid_git_repo",
                message: "Make sure you have access to the repository.",
              },
            },
            { status: 400 },
          )
        : undefined,
    );
    const error = await failure(settle(deploy(input(await stateDir()))));
    expect(error.fix).toContain(
      "https://github.com/apps/vercel/installations/new",
    );
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import { SetupError } from "../../errors.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
  saveAnswers,
} from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  json,
  stubGithub,
  tempDir,
  type Call,
} from "./github-test-helpers.ts";
import { ensureGithubRepo } from "./github-repo.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

const repoJson = (overrides: object = {}) => ({
  id: 42,
  full_name: "octo/my-bot",
  clone_url: "https://github.com/octo/my-bot.git",
  private: true,
  created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  owner: { login: "octo", type: "User" },
  ...overrides,
});

async function stateDir(kind: "intended" | "created", id?: string) {
  const dir = tempDir("botstack-gh-state-");
  await saveAnswers(dir, publicAnswersFixture);
  await recordIntent(dir, "github", "githubRepo", "octo/my-bot");
  if (kind === "created" && id !== undefined)
    await recordCreated(dir, "github", "githubRepo", "octo/my-bot", id);
  return dir;
}

describe("ensureGithubRepo", () => {
  const userOk = (call: Call) =>
    call.url.endsWith("/user") ? json({ login: "octo" }) : undefined;

  it("reuses a repo it intended to create less than an hour ago and creates nothing", async () => {
    const calls = stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/octo/my-bot")
          ? json(repoJson())
          : undefined),
    );
    const dir = await stateDir("intended");
    const repo = await ensureGithubRepo({
      dir,
      owner: undefined,
      name: "my-bot",
    });
    expect(repo).toEqual({
      id: 42,
      fullName: "octo/my-bot",
      cloneUrl: "https://github.com/octo/my-bot.git",
    });
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    const state = await loadSetupState(dir, "github");
    expect(state?.resources[0]).toMatchObject({ status: "created", id: "42" });
  });

  it("reuses a repo recorded as created with the same id, however old", async () => {
    stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/octo/my-bot")
          ? json(repoJson({ created_at: "2020-01-01T00:00:00Z" }))
          : undefined),
    );
    const dir = await stateDir("created", "42");
    const repo = await ensureGithubRepo({
      dir,
      owner: "octo",
      name: "my-bot",
    });
    expect(repo.id).toBe(42);
  });

  it("refuses a repo that exists but is not in setup state, suggesting BOTSTACK_GITHUB_REPO", async () => {
    stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/octo/my-bot")
          ? json(repoJson())
          : undefined),
    );
    const dir = tempDir("botstack-gh-state-");
    await saveAnswers(dir, publicAnswersFixture);
    const error = await ensureGithubRepo({
      dir,
      owner: undefined,
      name: "my-bot",
    }).catch((e: Error) => e);
    if (!(error instanceof SetupError)) throw error;
    expect(error.userMessage).toContain("octo/my-bot");
    expect(error.fix).toContain("BOTSTACK_GITHUB_REPO");
  });

  it("refuses an intended repo created more than an hour ago", async () => {
    stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/octo/my-bot")
          ? json(
              repoJson({
                created_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
              }),
            )
          : undefined),
    );
    const dir = await stateDir("intended");
    const error = await ensureGithubRepo({
      dir,
      owner: undefined,
      name: "my-bot",
    }).catch((e: Error) => e);
    if (!(error instanceof SetupError)) throw error;
    expect(error.fix).toContain("BOTSTACK_GITHUB_REPO");
  });

  it("refuses an intended repo owned by another login", async () => {
    stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/someone/my-bot")
          ? json(repoJson({ owner: { login: "someone", type: "User" } }))
          : undefined),
    );
    const dir = await stateDir("intended");
    const error = await ensureGithubRepo({
      dir,
      owner: "someone",
      name: "my-bot",
    }).catch((e: Error) => e);
    if (!(error instanceof SetupError)) throw error;
    expect(error.fix).toContain("BOTSTACK_GITHUB_REPO");
  });

  it("creates a private repo on the login's account and records its id", async () => {
    const calls = stubGithub(
      (call) =>
        userOk(call) ??
        (call.method === "POST" && call.url.endsWith("/user/repos")
          ? json(repoJson({ created_at: new Date().toISOString() }), {
              status: 201,
            })
          : undefined),
    );
    const dir = await stateDir("intended");
    const repo = await ensureGithubRepo({
      dir,
      owner: undefined,
      name: "my-bot",
    });
    expect(repo.id).toBe(42);
    const create = calls.find((c) => c.method === "POST");
    expect(JSON.parse(create?.body ?? "{}")).toMatchObject({
      name: "my-bot",
      private: true,
    });
    const state = await loadSetupState(dir, "github");
    expect(state?.resources[0]).toMatchObject({ status: "created", id: "42" });
  });

  it("tells the user to wait when GitHub is limiting how fast the account creates repos", async () => {
    stubGithub(
      (call) =>
        userOk(call) ??
        (call.method === "POST" && call.url.endsWith("/user/repos")
          ? json(
              {
                message:
                  "You have exceeded a secondary rate limit and have been temporarily blocked from content creation.",
              },
              { status: 403 },
            )
          : undefined),
    );
    const dir = await stateDir("intended");
    await expect(
      ensureGithubRepo({ dir, owner: undefined, name: "my-bot" }),
    ).rejects.toMatchObject({
      userMessage: expect.stringContaining("GitHub is limiting how fast"),
      nextCommand: "resume",
    });
  });

  it("creates under /orgs when the owner is an organization", async () => {
    const calls = stubGithub(
      (call) =>
        userOk(call) ??
        (call.method === "POST" && call.url.endsWith("/orgs/acme/repos")
          ? json(
              repoJson({
                full_name: "acme/my-bot",
                owner: { login: "acme", type: "Organization" },
              }),
              { status: 201 },
            )
          : undefined),
    );
    const dir = await stateDir("intended");
    const repo = await ensureGithubRepo({
      dir,
      owner: "acme",
      name: "my-bot",
    });
    expect(repo.fullName).toBe("acme/my-bot");
    expect(calls.some((c) => c.url.endsWith("/orgs/acme/repos"))).toBe(true);
  });
});

describe("ensureGithubRepo reuse limits", () => {
  const userOk = (call: Call) =>
    call.url.endsWith("/user") ? json({ login: "octo" }) : undefined;

  it("does not reuse an intended octo/my-bot for acme/my-bot", async () => {
    const calls = stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/acme/my-bot")
          ? json(
              repoJson({
                full_name: "acme/my-bot",
                owner: { login: "acme", type: "Organization" },
              }),
            )
          : undefined),
    );
    const dir = await stateDir("intended");
    const error = await ensureGithubRepo({
      dir,
      owner: "acme",
      name: "my-bot",
    }).catch((e: Error) => e);
    if (!(error instanceof SetupError)) throw error;
    expect(error.fix).toContain("BOTSTACK_GITHUB_REPO");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("tells the user to make a public repo private, not to rename it", async () => {
    stubGithub(
      (call) =>
        userOk(call) ??
        (call.url.endsWith("/repos/octo/my-bot")
          ? json(repoJson({ private: false }))
          : undefined),
    );
    const dir = await stateDir("intended");
    const error = await ensureGithubRepo({
      dir,
      owner: undefined,
      name: "my-bot",
    }).catch((e: Error) => e);
    if (!(error instanceof SetupError)) throw error;
    expect(error.fix).toContain("octo/my-bot private");
    expect(error.fix).not.toContain("BOTSTACK_GITHUB_REPO");
  });
});

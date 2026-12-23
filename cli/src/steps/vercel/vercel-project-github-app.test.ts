import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import { recordIntent, saveAnswers } from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  fakeLog,
  json,
  stubGithub as stubFetch,
  tempDir,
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

const installLink = "https://github.com/apps/vercel/installations/new";
const project = (overrides: object = {}) => ({
  id: "prj_1",
  name: "my-bot",
  link: { type: "github", org: "octo", repo: "my-bot" },
  ...overrides,
});
const appMissing = () =>
  json(
    {
      error: {
        code: "invalid_git_repo",
        message:
          "Failed to link octo/my-bot. Make sure you have access to the repository.",
      },
    },
    { status: 400 },
  );

async function setup(intended = false) {
  const dir = tempDir("botstack-vercel-app-");
  await saveAnswers(dir, publicAnswersFixture);
  if (intended) await recordIntent(dir, "vercel", "vercelProject", "my-bot");
  const opened: string[] = [];
  const { lines, log } = fakeLog();
  return {
    lines,
    opened,
    input: {
      dir,
      teamId: "team_1",
      name: "my-bot",
      repoFullName: "octo/my-bot",
      log,
      open: (url: string) => opened.push(url),
      pollIntervalMs: 0,
      pollTimeoutMs: 1000,
    },
  };
}

describe("ensureVercelProject without the Vercel GitHub app", () => {
  it("opens the app install page once and links the repo after it's installed", async () => {
    const posts = { count: 0 };
    stubFetch((call) => {
      if (call.method !== "POST") return undefined;
      posts.count += 1;
      return posts.count < 3 ? appMissing() : json(project());
    });
    const { input, opened, lines } = await setup();
    const result = await ensureVercelProject(input);
    expect(result.id).toBe("prj_1");
    expect(opened).toEqual([installLink]);
    expect(lines.join("\n")).toContain("octo/my-bot");
    expect(lines.join("\n")).toContain(installLink);
  });

  it("stops with a resume fix when the app isn't installed in time", async () => {
    stubFetch((call) => (call.method === "POST" ? appMissing() : undefined));
    const { input } = await setup();
    const error = await failure(
      ensureVercelProject({ ...input, pollTimeoutMs: 0 }),
    );
    expect(error.fix).toContain(installLink);
    expect(error.fix).toContain("octo/my-bot");
    expect(error.fix).toContain("vercel.com/account");
    expect(error.nextCommand).toBeUndefined();
    expect(error.cause).toBeInstanceOf(Error);
  });

  it("treats a missing GitHub login connection on the Vercel account the same way", async () => {
    stubFetch((call) =>
      call.method === "POST"
        ? json(
            {
              error: {
                code: "forbidden",
                message:
                  "You need to add a Login Connection to your GitHub account first.",
              },
            },
            { status: 400 },
          )
        : undefined,
    );
    const { input } = await setup();
    const error = await failure(
      ensureVercelProject({ ...input, pollTimeoutMs: 0 }),
    );
    expect(error.fix).toContain(installLink);
  });

  it("links its own project that Vercel left without a repository", async () => {
    const calls = stubFetch((call) => {
      if (call.method === "GET" && call.url.includes("/v9/projects/my-bot?"))
        return json(project({ link: null }));
      if (
        call.method === "POST" &&
        call.url.includes("/v9/projects/prj_1/link")
      )
        return json(project());
      return undefined;
    });
    const { input } = await setup(true);
    const result = await ensureVercelProject(input);
    expect(result.id).toBe("prj_1");
    const link = calls.find((c) => c.url.includes("/link"));
    expect(JSON.parse(link?.body ?? "{}")).toEqual({
      type: "github",
      repo: "octo/my-bot",
    });
    expect(calls.some((c) => c.url.includes("/v11/projects"))).toBe(false);
  });
});

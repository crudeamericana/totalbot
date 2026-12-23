import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../answers/_utils/public-answers.fixture.ts";
import {
  loadSetupState,
  recordIntent,
  saveAnswers,
} from "../state/setup-state.ts";
import { checkNamesAvailable } from "./checks/name-available.ts";
import { runPreflight } from "./preflight.ts";

vi.mock("../clis/machine.ts", async () => ({
  realMachine: (
    await import("../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

const spawnSync = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ spawnSync }));

const emptyDir = () => mkdtempSync(join(tmpdir(), "botstack-preflight-"));
const original = process.versions.node;
const setNode = (v: string) =>
  Object.defineProperty(process.versions, "node", {
    value: v,
    configurable: true,
  });

function stubApis(routes: { github?: number; vercel?: number }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string }) => {
      if (init?.method === "HEAD") return new Response("");
      if (url.includes("/repos/"))
        return new Response('{"full_name":"o/taken"}', {
          status: routes.github ?? 404,
        });
      if (url.includes("/v9/projects/"))
        return new Response('{"name":"taken"}', {
          status: routes.vercel ?? 404,
        });
      return new Response("");
    }),
  );
}

beforeEach(() => setNode("26.15.0"));
afterEach(() => {
  setNode(original);
  vi.unstubAllGlobals();
  spawnSync.mockReset();
});

it("returns every problem at once, each with a fix", async () => {
  setNode("25.0.0");
  spawnSync.mockReturnValue({ error: new Error("ENOENT"), status: null });
  stubApis({});
  const dir = emptyDir();
  writeFileSync(join(dir, "file.txt"), "x");
  const problems = await runPreflight({ dir });
  expect(problems).toHaveLength(3);
  expect(problems.every((p) => p.fix.length > 0)).toBe(true);
  const git = problems.find((p) => p.what.includes("git"));
  const platformFix: Record<string, string> = {
    darwin: "xcode-select --install",
    linux: "apt install git",
    win32: "git-scm.com/download/win",
  };
  expect(git?.fix).toContain(platformFix[process.platform] ?? "git-scm.com");
});

it("treats a folder holding only an earlier attempt's logs as empty", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  stubApis({});
  const dir = emptyDir();
  mkdirSync(join(dir, ".botstack", "logs"), { recursive: true });
  expect(await runPreflight({ dir })).toEqual([]);
});

it("passes when everything is fine", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  stubApis({});
  expect(await runPreflight({ dir: emptyDir() })).toEqual([]);
});

it("reports a taken GitHub repository name", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  stubApis({ github: 200 });
  const problems = await checkNamesAvailable({
    projectName: "taken",
    githubOwner: "owner",
    githubRepo: undefined,
    vercelTeamId: "team_1",
    state: undefined,
  });
  expect(problems).toEqual([
    {
      what: "A repository named taken already exists on GitHub",
      fix: expect.stringContaining("Pick another"),
    },
  ]);
});

it("reports a taken Vercel project name", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  stubApis({ vercel: 200 });
  const problems = await checkNamesAvailable({
    projectName: "taken",
    githubOwner: undefined,
    githubRepo: undefined,
    vercelTeamId: "team_1",
    state: undefined,
  });
  expect(problems.map((p) => p.what)).toEqual([
    "A project named taken already exists on Vercel",
  ]);
});

it("treats names that setup state records as ours", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  stubApis({ github: 200, vercel: 200 });
  const dir = emptyDir();
  mkdirSync(dir, { recursive: true });
  await saveAnswers(dir, { ...publicAnswersFixture, projectName: "taken" });
  await recordIntent(dir, "github", "githubRepo", "taken");
  await recordIntent(dir, "vercel", "vercelProject", "taken");
  const problems = await checkNamesAvailable({
    projectName: "taken",
    githubOwner: "owner",
    githubRepo: undefined,
    vercelTeamId: "team_1",
    state: await loadSetupState(dir, "signIn"),
  });
  expect(problems).toEqual([]);
});

it("reports a name it could not check when the service keeps failing", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  stubApis({ vercel: 503 });
  const problems = await checkNamesAvailable({
    projectName: "taken",
    githubOwner: undefined,
    githubRepo: undefined,
    vercelTeamId: "team_1",
    state: undefined,
  });
  expect(problems).toHaveLength(1);
  expect(problems[0]?.what).toBe(
    "Couldn't check whether taken is free on Vercel",
  );
  expect(problems[0]?.fix).toContain("https://www.vercel-status.com");
});

it("checks the GitHub repo name, not the project name, when githubRepo is set", async () => {
  spawnSync.mockReturnValue({ status: 0 });
  const fetchMock = vi.fn(async (url: string) =>
    url.includes("/repos/owner/other-repo")
      ? new Response('{"full_name":"owner/other-repo"}')
      : new Response("", { status: 404 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const problems = await checkNamesAvailable({
    projectName: "free-name",
    githubRepo: "other-repo",
    githubOwner: "owner",
    vercelTeamId: "team_1",
    state: undefined,
  });
  expect(problems).toHaveLength(1);
  expect(problems[0]?.what).toContain("other-repo");
  const urls = fetchMock.mock.calls.map(([url]) => url);
  expect(urls.some((u) => u.includes("/v9/projects/free-name"))).toBe(true);
});

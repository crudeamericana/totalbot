import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanTempDirs,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
import { envEntry, fakeVercelEnv } from "./fake-vercel-env.ts";
import { readProjectEnvNames } from "./read-project-env-names.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

describe("readProjectEnvNames", () => {
  it("finds a sensitive production entry without asking for values", async () => {
    const calls = stubFetch(
      fakeVercelEnv([
        envEntry("SLACK_BOT_TOKEN", "", {
          type: "sensitive",
          target: ["production"],
        }),
        envEntry("OTHER", "not-read", { target: ["preview"] }),
      ]).respond,
    );
    const names = await readProjectEnvNames({
      teamId: "team_1",
      projectId: "prj_1",
      names: ["SLACK_BOT_TOKEN", "OTHER", "MISSING"],
    });
    expect([...names]).toEqual(["SLACK_BOT_TOKEN"]);
    expect(calls.map((call) => call.url)).toEqual([
      expect.stringContaining("decrypt=false"),
    ]);
  });
});

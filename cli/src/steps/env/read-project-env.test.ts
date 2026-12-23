import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanTempDirs,
  fakeLog,
  stubGithub as stubFetch,
  type Call,
} from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import { envEntry, fakeVercelEnv } from "./fake-vercel-env.ts";
import { readProjectEnv } from "./read-project-env.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

const singleReads = (calls: Call[]) =>
  calls
    .map((call) => new URL(call.url).pathname)
    .filter((path) => path.startsWith("/v1/"));

describe("readProjectEnv", () => {
  it("reads only the asked names, one at a time, and registers them as secrets", async () => {
    const { log, secrets } = fakeLog();
    const vercel = fakeVercelEnv([
      envEntry("SLACK_BOT_TOKEN", "xoxb-prod", { target: ["production"] }),
      envEntry("SLACK_BOT_TOKEN", "xoxb-preview", { target: ["preview"] }),
      envEntry("OTHER", "not-asked"),
      envEntry("SEALED", "", { type: "sensitive" }),
    ]);
    const calls = stubFetch(vercel.respond);
    const result = await readProjectEnv({
      teamId: "team_1",
      projectId: "prj_1",
      names: ["SLACK_BOT_TOKEN", "SEALED", "MISSING"],
      log,
    });
    expect(result).toEqual({
      SLACK_BOT_TOKEN: "xoxb-prod",
      SEALED: undefined,
      MISSING: undefined,
    });
    expect(secrets).toEqual(["xoxb-prod"]);
    expect(calls[0]?.url).toContain("decrypt=false");
    expect(singleReads(calls)).toEqual([
      "/v1/projects/prj_1/env/env_SLACK_BOT_TOKEN_production",
    ]);
  });

  it("reports a preview-only variable as unset", async () => {
    const { log, secrets } = fakeLog();
    const vercel = fakeVercelEnv([
      envEntry("SLACK_BOT_TOKEN", "xoxb-preview", { target: ["preview"] }),
    ]);
    const calls = stubFetch(vercel.respond);
    const result = await readProjectEnv({
      teamId: "team_1",
      projectId: "prj_1",
      names: ["SLACK_BOT_TOKEN"],
      log,
    });
    expect(result).toEqual({ SLACK_BOT_TOKEN: undefined });
    expect(secrets).toEqual([]);
    expect(singleReads(calls)).toEqual([]);
  });

  it.each([401, 403, 404])(
    "turns a %i when reading one variable into a setup error",
    async (status) => {
      const { log } = fakeLog();
      const vercel = fakeVercelEnv([envEntry("SLACK_BOT_TOKEN", "xoxb-prod")]);
      stubFetch((call) =>
        call.url.includes("/v1/")
          ? new Response("body-secret", { status })
          : vercel.respond(call),
      );
      const error = await failure(
        readProjectEnv({
          teamId: "team_1",
          projectId: "prj_1",
          names: ["SLACK_BOT_TOKEN"],
          log,
        }),
      );
      expect(error.userMessage).toBe(
        "Vercel wouldn't read SLACK_BOT_TOKEN on the project",
      );
      expect(error.why).toContain(String(status));
      expect(JSON.stringify([error.cause, String(error.cause)])).not.toContain(
        "body-secret",
      );
    },
  );
});

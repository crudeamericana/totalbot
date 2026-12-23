import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import type { SetupStep } from "./errors.ts";
import { StoppedForTestError } from "./run-setup.errors.ts";
import { runSetup } from "./run-setup.ts";
import type { StepTable } from "./setup-context.ts";
import { saveAnswers } from "./state/setup-state.ts";

const tempDir = () => mkdtempSync(join(tmpdir(), "botstack-stop-"));

function stubTable(calls: string[]): StepTable {
  const step =
    (name: SetupStep): StepTable[SetupStep] =>
    async (ctx) => {
      calls.push(name);
      if (name === "answers")
        await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
      if (name === "vercel")
        ctx.vercel = {
          teamId: "team_1",
          teamSlug: "me",
          plan: "pro",
          projectId: "prj_1",
          productionUrl: "https://my-bot.vercel.app",
          productionUrlConfirmed: true,
        };
    };
  return {
    preflight: step("preflight"),
    signIn: step("signIn"),
    answers: step("answers"),
    download: step("download"),
    prune: step("prune"),
    github: step("github"),
    vercel: step("vercel"),
    stores: step("stores"),
    keys: step("keys"),
    channels: step("channels"),
    env: step("env"),
    migrate: step("migrate"),
    deploy: step("deploy"),
    webhooks: step("webhooks"),
  };
}

const create = (dir: string) => parseArgs(["--dir", dir]);

describe("BOTSTACK_E2E_STOP_AFTER", () => {
  it("stops after the named step and a re-run finishes", async () => {
    const dir = tempDir();
    const calls: string[] = [];
    const stopped = await runSetup({
      args: create(dir),
      env: { BOTSTACK_E2E_STOP_AFTER: "channels" },
      prompt: yesPrompt,
      steps: stubTable(calls),
      out: () => undefined,
    }).catch((caught: Error) => caught);
    expect(stopped).toBeInstanceOf(StoppedForTestError);
    expect(stopped).toMatchObject({ step: "channels" });
    expect(calls.at(-1)).toBe("channels");
    expect(calls).not.toContain("env");

    const again: string[] = [];
    await runSetup({
      args: parseArgs(["resume", "--dir", dir]),
      env: {},
      prompt: yesPrompt,
      steps: stubTable(again),
      out: () => undefined,
    });
    expect(again).toContain("env");
    expect(again).toContain("deploy");
    expect(again).not.toContain("download");
  });

  it("rejects a stop-after that names no step, before anything runs", async () => {
    const calls: string[] = [];
    const error = await runSetup({
      args: create(tempDir()),
      env: { BOTSTACK_E2E_STOP_AFTER: "chanels" },
      prompt: yesPrompt,
      steps: stubTable(calls),
      out: () => undefined,
    }).catch((caught: Error) => caught);
    expect(error).toMatchObject({
      _tag: "SetupError",
      userMessage: expect.stringContaining("BOTSTACK_E2E_STOP_AFTER"),
    });
    expect(calls).toEqual([]);
  });
});

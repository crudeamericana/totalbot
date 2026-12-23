import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { SetupError, setupSteps, type SetupStep } from "./errors.ts";
import { NothingToResumeError } from "./run-setup.errors.ts";
import { runSetup } from "./run-setup.ts";
import type { SetupContext, StepTable } from "./setup-context.ts";
import { completeStep, saveAnswers } from "./state/setup-state.ts";

const productionUrl = "https://my-bot.vercel.app";
const answers: Answers = {
  ...publicAnswersFixture,
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const noPrompt = yesPrompt;

const failure = (message: string) =>
  new SetupError({
    step: "stores",
    userMessage: message,
    why: "a test said so",
    fix: "none",
  });

const tempDir = () => mkdtempSync(join(tmpdir(), "botstack-run-"));

function stubTable(
  calls: string[],
  overrides: Partial<StepTable> = {},
): StepTable {
  const plain = (step: SetupStep) => async () => {
    calls.push(step);
  };
  return {
    preflight: async (ctx) => {
      calls.push("preflight");
      ctx.answers = answers;
    },
    signIn: plain("signIn"),
    answers: async (ctx) => {
      calls.push("answers");
      await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
    },
    download: plain("download"),
    prune: plain("prune"),
    github: plain("github"),
    vercel: async (ctx) => {
      calls.push("vercel");
      ctx.vercel = {
        teamId: "team_1",
        teamSlug: "me",
        plan: "pro",
        projectId: "prj_1",
        productionUrl,
        productionUrlConfirmed: true,
      };
    },
    stores: plain("stores"),
    keys: plain("keys"),
    channels: plain("channels"),
    env: plain("env"),
    migrate: plain("migrate"),
    deploy: plain("deploy"),
    webhooks: plain("webhooks"),
    ...overrides,
  };
}

const create = (dir: string, extra: string[] = []) =>
  parseArgs(["--dir", dir, ...extra]);
const resume = (dir: string) => parseArgs(["resume", "--dir", dir]);

function run(
  args: ReturnType<typeof parseArgs>,
  steps: StepTable,
  lines: string[] = [],
) {
  return runSetup({
    args,
    env: {},
    prompt: noPrompt,
    steps,
    out: (line) => lines.push(line),
  });
}

describe("runSetup", () => {
  it("runs every step in the global order and prints the production URL", async () => {
    const calls: string[] = [];
    const lines: string[] = [];
    const result = await run(create(tempDir()), stubTable(calls), lines);
    expect(calls).toEqual([...setupSteps]);
    expect(result).toEqual({ productionUrl });
    expect(lines.join("\n")).toContain(productionUrl);
  });

  it("stops at a failing step, and resume skips what completed then continues from it", async () => {
    const dir = tempDir();
    const calls: string[] = [];
    const failing = { on: true };
    const steps = stubTable(calls, {
      stores: async () => {
        calls.push("stores");
        if (failing.on) throw failure("boom");
      },
    });
    await expect(run(create(dir), steps)).rejects.toThrow("boom");
    expect(calls.at(-1)).toBe("stores");
    expect(calls).not.toContain("keys");

    calls.length = 0;
    failing.on = false;
    await run(resume(dir), steps);
    expect(calls).toEqual([
      "preflight",
      "signIn",
      "github",
      "vercel",
      "stores",
      "keys",
      "channels",
      "env",
      "migrate",
      "deploy",
      "webhooks",
    ]);
  });

  it("re-runs a completed step only when a later step still needs its value", async () => {
    const dir = tempDir();
    const calls: string[] = [];
    const failing = { on: true };
    const steps = stubTable(calls, {
      deploy: async () => {
        calls.push("deploy");
        if (failing.on) throw failure("build failed");
      },
    });
    await expect(run(create(dir), steps)).rejects.toThrow("build failed");

    calls.length = 0;
    failing.on = false;
    await run(resume(dir), steps);
    expect(calls).toEqual([
      "preflight",
      "signIn",
      "github",
      "vercel",
      "channels",
      "deploy",
      "webhooks",
    ]);
  });

  it("re-runs the producers of a failed env step: stores, keys and what they need", async () => {
    const dir = tempDir();
    const calls: string[] = [];
    const failing = { on: true };
    const steps = stubTable(calls, {
      env: async () => {
        calls.push("env");
        if (failing.on) throw failure("vercel said no");
      },
    });
    await expect(run(create(dir), steps)).rejects.toThrow("vercel said no");

    calls.length = 0;
    failing.on = false;
    await run(resume(dir), steps);
    expect(calls).toEqual([
      "preflight",
      "signIn",
      "github",
      "vercel",
      "stores",
      "keys",
      "channels",
      "env",
      "migrate",
      "deploy",
      "webhooks",
    ]);
  });

  it("skips a completed step nothing later needs", async () => {
    const dir = tempDir();
    await saveAnswers(dir, publicAnswersFixture);
    for (const step of setupSteps.filter((s) => s !== "webhooks"))
      await completeStep(dir, step);
    const calls: string[] = [];
    await run(resume(dir), stubTable(calls));
    expect(calls).toEqual([
      "preflight",
      "signIn",
      "github",
      "vercel",
      "channels",
      "webhooks",
    ]);
  });

  it("a re-run with nothing new doesn't redeploy", async () => {
    const dir = tempDir();
    await saveAnswers(dir, publicAnswersFixture);
    for (const step of setupSteps.filter((s) => s !== "webhooks"))
      await completeStep(dir, step);
    const calls: string[] = [];
    const lines: string[] = [];
    await run(resume(dir), stubTable(calls), lines);
    expect(calls).not.toContain("deploy");
    expect(calls).not.toContain("env");
    expect(lines).toContain("✓ Deploy: already done");
  });

  it("a re-run that changed a channel redeploys once", async () => {
    const dir = tempDir();
    await saveAnswers(dir, publicAnswersFixture);
    for (const step of setupSteps.filter((s) => s !== "webhooks"))
      await completeStep(dir, step);
    const calls: string[] = [];
    const lines: string[] = [];
    const steps = stubTable(calls, {
      channels: async (ctx) => {
        calls.push("channels");
        ctx.stale = true;
      },
    });
    await run(resume(dir), steps, lines);
    expect(calls.filter((c) => c === "deploy")).toHaveLength(1);
    expect(calls.indexOf("env")).toBeGreaterThan(calls.indexOf("channels"));
    expect(calls.indexOf("webhooks")).toBeGreaterThan(calls.indexOf("deploy"));
    expect(lines).not.toContain("✓ Deploy: already done");
  });

  it("says there is nothing to resume when there is no setup state", async () => {
    const dir = tempDir();
    const calls: string[] = [];
    const error = await run(resume(dir), stubTable(calls)).catch(
      (caught: Error) => caught,
    );
    expect(error).toBeInstanceOf(NothingToResumeError);
    expect(calls).toEqual([]);
  });

  it("continues when the folder has a setup, and creates when it has none", async () => {
    const seen: (string | undefined)[] = [];
    const steps = stubTable([], {
      signIn: async (ctx) => {
        seen.push(ctx.args.command);
      },
    });
    const withSetup = tempDir();
    await saveAnswers(withSetup, publicAnswersFixture);
    await run(parseArgs(["--dir", withSetup]), steps);
    await run(parseArgs(["--dir", tempDir()]), steps);
    expect(seen).toEqual(["continue", "create"]);
  });

  it("defaults the template to the CLI version and rejects a ref with ..", async () => {
    const seen: string[] = [];
    await run(
      create(tempDir()),
      stubTable([], {
        download: async (ctx: SetupContext) => {
          seen.push(ctx.template);
        },
      }),
    );
    expect(seen).toEqual([expect.stringMatching(/^v\d+\.\d+\.\d+/)]);

    const calls: string[] = [];
    const error = await run(
      create(tempDir(), ["--template", "v1/../main"]),
      stubTable(calls),
    ).catch((caught: Error) => caught);
    expect(error).toMatchObject({
      _tag: "SetupError",
      userMessage: expect.stringContaining("--template"),
    });
    expect(calls).toEqual([]);
  });
});

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { defaultSteps } from "./default-steps.ts";
import { SetupError, setupSteps, type SetupStep } from "./errors.ts";
import { runSetup } from "./run-setup.ts";
import type { StepTable } from "./setup-context.ts";
import {
  completeStep,
  recordCreated,
  recordIntent,
  saveAnswers,
} from "./state/setup-state.ts";
import { settle } from "./steps/deploy/deploy-test-helpers.ts";
import { fakeVercelProject } from "./steps/deploy/fake-vercel-project.ts";
import { cleanTempDirs, tempDir } from "./steps/github/github-test-helpers.ts";

vi.mock("./clis/machine.ts", async () => ({
  realMachine: (
    await import("./clis/cli-test-helpers.ts")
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

const productionUrl = "https://my-bot.vercel.app";
const answers: Answers = {
  ...publicAnswersFixture,
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;

function stubTable(
  calls: string[],
  overrides: Partial<StepTable> = {},
): StepTable {
  const plain =
    (name: SetupStep): StepTable[SetupStep] =>
    async (ctx) => {
      calls.push(name);
      if (name === "preflight") ctx.answers = answers;
      if (name === "github")
        ctx.github = { repoId: 42, repoFullName: "octo/my-bot" };
      if (name === "vercel")
        ctx.vercel = {
          teamId: "team_1",
          teamSlug: "octo",
          plan: "pro",
          projectId: "prj_1",
          productionUrl,
          productionUrlConfirmed: true,
        };
    };
  return {
    preflight: plain("preflight"),
    signIn: plain("signIn"),
    answers: plain("answers"),
    download: plain("download"),
    prune: plain("prune"),
    github: plain("github"),
    vercel: plain("vercel"),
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

async function deployedBot() {
  const dir = tempDir("botstack-redeploy-");
  await saveAnswers(dir, publicAnswersFixture);
  for (const step of setupSteps) await completeStep(dir, step);
  await recordIntent(dir, "deploy", "deployment", "my-bot");
  await recordCreated(dir, "deploy", "deployment", "my-bot", "dpl_old");
  return dir;
}

const resume = (dir: string) => parseArgs(["resume", "--dir", dir]);
const run = (dir: string, steps: StepTable, lines: string[] = []) =>
  settle(
    runSetup({
      args: resume(dir),
      env: {},
      prompt: yesPrompt,
      steps,
      out: (line) => lines.push(line),
    }),
  );

describe("a re-run that adds a channel to a deployed bot", () => {
  it("builds a new production deployment exactly once instead of reusing the live one", async () => {
    const { world } = fakeVercelProject({
      authUrl: productionUrl,
      authUpdatedAt: minutesAgo(10),
      deployments: [{ uid: "dpl_old", created: minutesAgo(5) }],
    });
    const dir = await deployedBot();
    const calls: string[] = [];
    await run(
      dir,
      stubTable(calls, {
        channels: async (ctx) => {
          calls.push("channels");
          ctx.stale = true;
        },
        deploy: defaultSteps.deploy,
      }),
    );
    expect(world.deploymentPosts).toBe(1);
  });
});

describe("a stale run interrupted before deploy", () => {
  it("deploys on the re-run, then a later re-run says deploy is already done", async () => {
    const dir = await deployedBot();
    const failing = { on: true };
    const first: string[] = [];
    const error = await run(
      dir,
      stubTable(first, {
        channels: async (ctx) => {
          first.push("channels");
          ctx.stale = true;
        },
        env: async () => {
          first.push("env");
          if (failing.on)
            throw new SetupError({
              step: "env",
              userMessage: "interrupted",
              why: "a test said so",
              fix: "none",
            });
        },
      }),
    ).catch((caught: Error) => caught);
    expect(error).toMatchObject({ userMessage: "interrupted" });
    expect(first).not.toContain("deploy");
    expect(
      JSON.parse(readFileSync(join(dir, ".botstack", "setup.json"), "utf8")),
    ).toMatchObject({ redeployNeeded: true });

    failing.on = false;
    const second: string[] = [];
    const secondLines: string[] = [];
    await run(dir, stubTable(second), secondLines);
    expect(second).toContain("env");
    expect(second).toContain("deploy");
    expect(secondLines).not.toContain("✓ Deploy: already done");

    const third: string[] = [];
    const thirdLines: string[] = [];
    await run(dir, stubTable(third), thirdLines);
    expect(third).not.toContain("deploy");
    expect(thirdLines).toContain("✓ Deploy: already done");
  });
});

describe("a step that fails after marking the run stale", () => {
  it("reports the step's own error even when saving the mark fails too", async () => {
    const dir = await deployedBot();
    const error = await run(
      dir,
      stubTable([], {
        channels: async (ctx) => {
          ctx.stale = true;
          writeFileSync(join(dir, ".botstack", "setup.json"), "{");
          throw new SetupError({
            step: "channels",
            userMessage: "the channel step failed",
            why: "a test said so",
            fix: "none",
          });
        },
      }),
    ).catch((caught: Error) => caught);
    expect(error).toMatchObject({ userMessage: "the channel step failed" });
  });
});

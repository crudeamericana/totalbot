import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSetupState } from "../../state/setup-state.ts";
import { cleanTempDirs, fakeLog } from "../github/github-test-helpers.ts";
import { hobbyLine, input, settle, stateDir } from "./deploy-test-helpers.ts";
import { fakeVercelProject } from "./fake-vercel-project.ts";
import { planLimitWarnings } from "./plan-limits.ts";
import { runDeployStep } from "./run-deploy-step.ts";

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

const guessed = "https://my-bot.vercel.app";
const assigned = "https://my-bot-a1b2.vercel.app";
const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000;

function step(
  dir: string,
  over: {
    productionUrl?: string;
    productionUrlConfirmed?: boolean;
    forceNew?: boolean;
  } = {},
) {
  const { log, lines } = fakeLog();
  return {
    lines,
    input: {
      ...input(dir),
      productionUrlConfirmed: false,
      forceNew: false,
      plan: "pro" as const,
      log,
      ...over,
    },
  };
}

describe("plan limits and the deploy step", () => {
  it("warns about routines on Hobby only", () => {
    expect(planLimitWarnings("hobby")).toContain(hobbyLine);
    expect(planLimitWarnings("pro")).toEqual([]);
    expect(planLimitWarnings("enterprise")).toEqual([]);
  });

  it("prints the warnings before the deployment is created, then completes deploy", async () => {
    const { world } = fakeVercelProject({
      authUrl: guessed,
      authUpdatedAt: minutesAgo(1),
    });
    const dir = await stateDir();
    const { input: stepInput, lines } = step(dir, {
      productionUrlConfirmed: true,
    });
    const result = await settle(runDeployStep({ ...stepInput, plan: "hobby" }));
    expect(lines[0]).toBe(hobbyLine);
    expect(world.deploymentPosts).toBe(1);
    expect(result.deploymentId).toBe("dpl_1");
    expect((await loadSetupState(dir, "deploy"))?.completedSteps).toEqual([
      "migrate",
      "deploy",
    ]);
  });
});

describe("the production URL after the first deploy", () => {
  it("completes when Vercel confirms the guessed domain", async () => {
    const { world } = fakeVercelProject({
      domain: "my-bot.vercel.app",
      authUrl: guessed,
      authUpdatedAt: minutesAgo(1),
    });
    const result = await settle(runDeployStep(step(await stateDir()).input));
    expect(result.url).toBe(guessed);
    expect(world.envWrites).toBe(0);
    expect(world.deploymentPosts).toBe(1);
  });

  it("when Vercel assigned another address, points BETTER_AUTH_URL at it, and builds again", async () => {
    const { world } = fakeVercelProject({
      domain: "my-bot-a1b2.vercel.app",
      authUrl: guessed,
      authUpdatedAt: minutesAgo(1),
    });
    const dir = await stateDir();
    const { input: stepInput } = step(dir);
    const result = await settle(runDeployStep(stepInput));
    expect(world.authUrl).toBe(assigned);
    expect(world.deploymentPosts).toBe(2);
    expect(result).toEqual({ deploymentId: "dpl_2", url: assigned });
    expect((await loadSetupState(dir, "deploy"))?.completedSteps).toContain(
      "deploy",
    );
  });
});

describe("a resume after the production address changed", () => {
  it("does not report a build made with the old address as live", async () => {
    const { world } = fakeVercelProject({
      authUrl: guessed,
      authUpdatedAt: minutesAgo(10),
      deployments: [{ uid: "dpl_old", created: minutesAgo(5) }],
    });
    const dir = await stateDir("dpl_old");
    const { input: stepInput } = step(dir, {
      productionUrl: assigned,
      productionUrlConfirmed: true,
    });
    const result = await settle(runDeployStep(stepInput));
    expect(world.authUrl).toBe(assigned);
    expect(world.deploymentPosts).toBe(1);
    expect(result.deploymentId).not.toBe("dpl_old");
  });

  it("builds again when the last run fixed BETTER_AUTH_URL but stopped before the new build", async () => {
    const { world } = fakeVercelProject({
      authUrl: assigned,
      authUpdatedAt: minutesAgo(2),
      deployments: [{ uid: "dpl_old", created: minutesAgo(5) }],
    });
    const dir = await stateDir("dpl_old");
    const { input: stepInput } = step(dir, {
      productionUrl: assigned,
      productionUrlConfirmed: true,
    });
    const result = await settle(runDeployStep(stepInput));
    expect(world.envWrites).toBe(0);
    expect(world.deploymentPosts).toBe(1);
    expect(result.deploymentId).toBe("dpl_1");
  });

  it("on a run that changed nothing, reuses a build made after BETTER_AUTH_URL was last set", async () => {
    const { world } = fakeVercelProject({
      authUrl: assigned,
      authUpdatedAt: minutesAgo(10),
      deployments: [{ uid: "dpl_old", created: minutesAgo(5) }],
    });
    const dir = await stateDir("dpl_old");
    const { input: stepInput } = step(dir, {
      productionUrl: assigned,
      productionUrlConfirmed: true,
    });
    const result = await settle(runDeployStep(stepInput));
    expect(world.envWrites).toBe(0);
    expect(world.deploymentPosts).toBe(0);
    expect(result.deploymentId).toBe("dpl_old");
  });

  it("on a run that changed something, builds anew instead of reusing that build", async () => {
    const { world } = fakeVercelProject({
      authUrl: assigned,
      authUpdatedAt: minutesAgo(10),
      deployments: [{ uid: "dpl_old", created: minutesAgo(5) }],
    });
    const dir = await stateDir("dpl_old");
    const { input: stepInput } = step(dir, {
      productionUrl: assigned,
      productionUrlConfirmed: true,
      forceNew: true,
    });
    const result = await settle(runDeployStep(stepInput));
    expect(world.deploymentPosts).toBe(1);
    expect(result.deploymentId).toBe("dpl_1");
  });
});

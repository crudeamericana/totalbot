import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import {
  completeStep,
  recordCreated,
  saveAnswers,
} from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  stubGithub as stubFetch,
  tempDir,
} from "../github/github-test-helpers.ts";
import { readDeployedUrl } from "./read-deployed-url.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

async function bot(input: { deployed: boolean; url?: string }) {
  const dir = tempDir("botstack-deployed-url-");
  await saveAnswers(dir, publicAnswersFixture);
  await recordCreated(
    dir,
    "deploy",
    "deployment",
    "my-bot",
    "dpl_1",
    input.url,
  );
  if (input.deployed) await completeStep(dir, "deploy");
  return { dir, projectName: "my-bot" };
}

describe("readDeployedUrl", () => {
  it("is undefined before deploy has completed, without asking Vercel", async () => {
    const calls = stubFetch(() => undefined);
    expect(await readDeployedUrl(await bot({ deployed: false }))).toBe(
      undefined,
    );
    expect(calls).toEqual([]);
  });

  it("is the address recorded with the deployment", async () => {
    const calls = stubFetch(() => undefined);
    expect(
      await readDeployedUrl(
        await bot({ deployed: true, url: "https://my-bot.example.com" }),
      ),
    ).toBe("https://my-bot.example.com");
    expect(calls).toEqual([]);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { defaultSteps } from "./default-steps.ts";
import type { SetupStep } from "./errors.ts";
import { runSetup } from "./run-setup.ts";
import type { SetupContext, StepTable } from "./setup-context.ts";
import { saveAnswers } from "./state/setup-state.ts";
import type { PhotonCall } from "./steps/channels/photon/fake-photon-api.ts";
import {
  fakePhotonFetch,
  freshWorld,
} from "./steps/channels/photon/photon-test-helpers.ts";
import { fakeVercelEnv } from "./steps/env/fake-vercel-env.ts";
import { cleanTempDirs, tempDir } from "./steps/github/github-test-helpers.ts";

vi.mock("./clis/machine.ts", async () => {
  const { fetchBridgeMachine } = await import("./clis/cli-test-helpers.ts");
  return { realMachine: { ...fetchBridgeMachine(), isTerminal: true } };
});

vi.mock("./steps/channels/photon/_utils/wait-ms.ts", () => ({
  waitMs: async () => undefined,
}));

vi.mock("./steps/channels/restore-picked-channels.ts", () => ({
  restorePickedChannels: async () => undefined,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

const productionUrl = "https://my-bot.vercel.app";
const answers: Answers = {
  ...publicAnswersFixture,
  selection: { ...publicAnswersFixture.selection, channels: ["telegram"] },
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const real: SetupStep[] = ["channels", "env", "webhooks"];

function steps(ran: SetupStep[]): StepTable {
  const plain =
    (name: SetupStep): StepTable[SetupStep] =>
    async (ctx) => {
      ran.push(name);
      if (name === "preflight") ctx.answers = answers;
      if (name === "signIn")
        ctx.signIn = {
          github: { gh: "gh", login: "octo" },
          vercel: { teamId: "team_1", teamSlug: "octo", plan: "pro" },
        };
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
  const step = (name: SetupStep): StepTable[SetupStep] =>
    real.includes(name)
      ? async (ctx) => {
          ran.push(name);
          await defaultSteps[name](ctx);
        }
      : plain(name);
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

async function run(dir: string, ran: SetupStep[], lines: string[]) {
  const seen: { ctx?: SetupContext } = {};
  await runSetup({
    args: parseArgs(["resume", "--yes", "--dir", dir]),
    env: { PHOTON_API_TOKEN: "test-photon-token" },
    prompt: yesPrompt,
    steps: steps(ran),
    out: (line) => lines.push(line),
    onContext: (ctx) => {
      seen.ctx = ctx;
    },
  });
  return seen;
}

describe("an identical re-run of a bot with Telegram", () => {
  it("finds the Photon project, key, webhook and bot, and writes, deploys and re-points nothing", async () => {
    const vercel = fakeVercelEnv([]);
    const photonCalls: PhotonCall[] = [];
    const photon = fakePhotonFetch(
      freshWorld({ telegramFinishes: true }),
      photonCalls,
    );
    const writesToPhoton = () =>
      photonCalls
        .filter((c) => c.method !== "GET")
        .map((c) => `${c.method} ${c.path}`);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init: RequestInit) =>
        Promise.resolve(
          photon(url, init) ??
            vercel.respond({
              method: init.method ?? "GET",
              url,
              body: typeof init.body === "string" ? init.body : undefined,
            }) ??
            new Response("{}", { status: 404 }),
        ),
      ),
    );
    const dir = tempDir("botstack-photon-rerun-");
    await saveAnswers(dir, {
      ...publicAnswersFixture,
      selection: answers.selection,
    });

    const first: SetupStep[] = [];
    await run(dir, first, []);
    expect(first).toContain("deploy");
    const stored = vercel.world.entries.find(
      (e) => e.key === "PHOTON_TELEGRAM_BOT_USERNAME",
    )?.value;
    expect(stored).toBe("my_bot");
    const writes = vercel.world.writes.length;
    expect(writesToPhoton()).toEqual([
      "POST /v1/organizations/pho_org_1/projects",
      "POST /v1/projects/pho_prj_1/api-keys",
      "POST /v1/projects/pho_prj_1/webhooks/destinations",
      "POST /v1/projects/pho_prj_1/platforms/telegram/bots",
    ]);

    photonCalls.length = 0;
    const again: SetupStep[] = [];
    const lines: string[] = [];
    const { ctx } = await run(dir, again, lines);

    expect(ctx?.channelExistingEnv.PHOTON_API_KEY).toBe("test-api-key-2");
    expect(vercel.world.writes).toHaveLength(writes);
    expect(again).not.toContain("env");
    expect(again).not.toContain("deploy");
    expect(lines).toContain("✓ Telegram: already done");
    expect(lines).toContain("✓ Photon webhook: already done");
    expect(writesToPhoton()).toEqual([]);
  });
});

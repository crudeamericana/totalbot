import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import type { PromptFn } from "./answers/prompt-fn.ts";
import { defaultSteps } from "./default-steps.ts";
import { SetupError, type SetupStep } from "./errors.ts";
import { runSetup } from "./run-setup.ts";
import type { StepTable } from "./setup-context.ts";
import { saveAnswers } from "./state/setup-state.ts";
import { scriptedPrompt } from "./steps/channels/scripted-prompt.ts";
import {
  envEntry,
  fakeVercelEnv,
  type FakeEnvEntry,
} from "./steps/env/fake-vercel-env.ts";
import {
  cleanTempDirs,
  json,
  tempDir,
} from "./steps/github/github-test-helpers.ts";

const imessage = vi.hoisted(() => ({ fails: true }));

vi.mock("./clis/machine.ts", async () => ({
  realMachine: (
    await import("./clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

vi.mock("./steps/channels/restore-picked-channels.ts", () => ({
  restorePickedChannels: async () => undefined,
}));

vi.mock("./steps/channels/channels.ts", async () => {
  const quiet = {
    envNames: [],
    provision: async () => ({ env: {}, changed: false }),
    connect: async () => undefined,
  };
  return {
    channelSetups: {
      telegram: { id: "telegram", ...quiet },
      imessage: {
        id: "imessage",
        ...quiet,
        provision: async () => {
          if (imessage.fails)
            throw new SetupError({
              step: "channels",
              userMessage: "Photon is down",
              why: "A test stops the run here.",
              fix: "Run setup again.",
            });
          return { env: {}, changed: false };
        },
      },
      slack: { id: "slack", ...quiet },
    },
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
  imessage.fails = true;
});

const composioKey = ["ck", "resume", "good"].join("-");
const productionUrl = "https://my-bot.vercel.app";
const answers: Answers = {
  ...publicAnswersFixture,
  selection: {
    ...publicAnswersFixture.selection,
    channels: ["telegram", "imessage"],
  },
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const real: SetupStep[] = ["keys", "channels", "env", "webhooks"];

function steps(): StepTable {
  const plain =
    (name: SetupStep): StepTable[SetupStep] =>
    async (ctx) => {
      if (name === "preflight") ctx.answers = answers;
      if (name === "signIn")
        ctx.signIn = {
          github: { gh: "gh", login: "octo" },
          vercel: { teamId: "team_1", teamSlug: "octo", plan: "pro" },
        };
      if (name === "github") ctx.github = { repoId: 1, repoFullName: "o/r" };
      if (name === "vercel")
        ctx.vercel = {
          teamId: "team_1",
          teamSlug: "octo",
          plan: "pro",
          projectId: "prj_1",
          productionUrl,
          productionUrlConfirmed: true,
        };
      if (name === "stores")
        ctx.stores = { migrationUrl: undefined, projectEnv: {} };
    };
  const step = (name: SetupStep) =>
    real.includes(name) ? defaultSteps[name] : plain(name);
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

/** Vercel's env endpoints over `entries`, and Composio accepting only `composioKey`. */
function stubServices(entries: FakeEnvEntry[]) {
  const vercel = fakeVercelEnv(entries);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit) => {
      if (url.startsWith("https://backend.composio.dev/"))
        return Promise.resolve(
          new Headers(init.headers).get("x-api-key") === composioKey
            ? json({ items: [] })
            : new Response("{}", { status: 401 }),
        );
      const answer = vercel.respond({
        method: init.method ?? "GET",
        url,
        body: typeof init.body === "string" ? init.body : undefined,
      });
      return Promise.resolve(answer ?? new Response("{}", { status: 404 }));
    }),
  );
  return vercel;
}

async function run(dir: string, prompt: PromptFn, lines: string[] = []) {
  await runSetup({
    args: parseArgs(["resume", "--dir", dir]),
    env: {},
    prompt,
    steps: steps(),
    out: (line) => lines.push(line),
  });
}

async function botDir() {
  const dir = tempDir("botstack-resume-secrets-");
  await saveAnswers(dir, {
    ...publicAnswersFixture,
    selection: answers.selection,
  });
  return dir;
}

const pastes = (asked: string[]) =>
  asked.filter((message) => message.startsWith("Paste"));

describe("a run stopped in the channels step, then resumed", () => {
  it("asks for the Composio key once across both runs", async () => {
    const vercel = stubServices([]);
    const dir = await botDir();
    const first = scriptedPrompt({
      passwords: [composioKey],
      selects: ["skip"],
    });
    await expect(run(dir, first.prompt)).rejects.toThrow(SetupError);
    expect(pastes(first.asked)).toEqual(["Paste your Composio API key"]);
    expect(vercel.world.entries.map((e) => e.key)).toContain(
      "COMPOSIO_API_KEY",
    );

    imessage.fails = false;
    const writesBefore = vercel.world.writes.length;
    const again = scriptedPrompt({});
    const lines: string[] = [];
    await run(dir, again.prompt, lines);

    expect(again.asked).toEqual([]);
    expect(lines).toContain("✓ Composio API key: already saved");
    const resumedWrites = vercel.world.writes.slice(writesBefore);
    expect(resumedWrites).not.toContain("COMPOSIO_API_KEY");
    expect(
      vercel.world.entries.filter((e) => e.key === "COMPOSIO_API_KEY"),
    ).toHaveLength(1);
  });

  it("asks again for a saved Composio key that is no longer accepted, and saves the new one", async () => {
    const vercel = stubServices([
      envEntry("COMPOSIO_API_KEY", ["ck", "revoked"].join("-")),
    ]);
    const dir = await botDir();
    imessage.fails = false;
    const { prompt, asked } = scriptedPrompt({
      passwords: [composioKey],
      selects: ["skip"],
    });
    const lines: string[] = [];
    await run(dir, prompt, lines);
    expect(pastes(asked)).toContain("Paste your Composio API key");
    expect(lines.join("\n")).toContain(
      "The Composio API key saved on the Vercel project wasn't accepted",
    );
    expect(
      vercel.world.entries.find((e) => e.key === "COMPOSIO_API_KEY")?.value,
    ).toBe(composioKey);
  });
});

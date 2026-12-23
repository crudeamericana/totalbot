import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import type { Answers } from "./answers/answers-schema.ts";
import { parseArgs } from "./answers/parse-args.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { defaultSteps } from "./default-steps.ts";
import type { SetupStep } from "./errors.ts";
import { runSetup } from "./run-setup.ts";
import type { StepTable } from "./setup-context.ts";
import {
  loadSetupState,
  recordCreated,
  saveAnswers,
} from "./state/setup-state.ts";
import type { PhotonCall } from "./steps/channels/photon/fake-photon-api.ts";
import {
  fakePhotonFetch,
  freshWorld as freshPhotonWorld,
} from "./steps/channels/photon/photon-test-helpers.ts";
import {
  apiKey,
  fakeComposioFetch,
  freshWorld as freshComposioWorld,
  type ComposioCall,
} from "./steps/channels/slack/slack-test-helpers.ts";
import { envEntry, fakeVercelEnv } from "./steps/env/fake-vercel-env.ts";
import {
  cleanTempDirs,
  json,
  tempDir,
  type Call,
} from "./steps/github/github-test-helpers.ts";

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

const guessed = "https://my-bot.vercel.app";
const custom = "https://my-bot.preview.example.com";
const answers: Answers = {
  ...publicAnswersFixture,
  selection: {
    ...publicAnswersFixture.selection,
    channels: ["imessage", "slack"],
  },
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const real: SetupStep[] = ["vercel", "channels", "env", "deploy", "webhooks"];

function steps(ran: SetupStep[]): StepTable {
  const plain =
    (name: SetupStep): StepTable[SetupStep] =>
    async (ctx) => {
      if (name === "preflight") ctx.answers = answers;
      if (name === "signIn")
        ctx.signIn = {
          github: { gh: "gh", login: "octo" },
          vercel: { teamId: "team_1", teamSlug: "octo", plan: "pro" },
        };
      if (name === "github")
        ctx.github = { repoId: 42, repoFullName: "octo/my-bot" };
      if (name === "stores")
        ctx.stores = { migrationUrl: undefined, projectEnv: {} };
      if (name === "keys") ctx.keys = {};
    };
  const step =
    (name: SetupStep): StepTable[SetupStep] =>
    async (ctx) => {
      ran.push(name);
      await (real.includes(name) ? defaultSteps[name] : plain(name))(ctx);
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

/** Vercel (project, domains, env, deployments that are READY at once), Photon and Composio behind one fetch. */
function fakeServices() {
  const vercel = fakeVercelEnv([envEntry("COMPOSIO_API_KEY", apiKey)]);
  const photon = freshPhotonWorld();
  const composio = freshComposioWorld();
  const world: { domains: object[]; deploymentPosts: number } = {
    domains: [],
    deploymentPosts: 0,
  };
  const photonCalls: PhotonCall[] = [];
  const composioCalls: ComposioCall[] = [];
  const answerPhoton = fakePhotonFetch(photon, photonCalls);
  const answerComposio = fakeComposioFetch(composio, composioCalls);
  const answerVercel = (call: Call): Response | undefined => {
    const { pathname } = new URL(call.url);
    if (pathname === "/v9/projects/my-bot")
      return json({
        id: "prj_1",
        name: "my-bot",
        link: { type: "github", org: "octo", repo: "my-bot" },
      });
    if (pathname === "/v9/projects/prj_1/domains")
      return json({ domains: world.domains });
    if (pathname === "/v6/deployments") return json({ deployments: [] });
    if (pathname === "/v13/deployments" && call.method === "POST") {
      world.deploymentPosts += 1;
      return json({
        id: `dpl_${world.deploymentPosts}`,
        readyState: "READY",
        createdAt: Date.now(),
      });
    }
    return vercel.respond(call);
  };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit) =>
      Promise.resolve(
        answerPhoton(url, init) ??
          answerComposio(url, init) ??
          answerVercel({
            method: init.method ?? "GET",
            url,
            body: typeof init.body === "string" ? init.body : undefined,
          }) ??
          new Response("{}", { status: 404 }),
      ),
    ),
  );
  const envValue = (key: string) =>
    vercel.world.entries.find(
      (e) => e.key === key && e.target.includes("production"),
    )?.value;
  return { world, vercel, photon, composio, envValue };
}

async function run(dir: string, ran: SetupStep[], lines: string[]) {
  return runSetup({
    args: parseArgs(["resume", "--yes", "--dir", dir]),
    env: { PHOTON_API_TOKEN: "test-photon-token" },
    prompt: yesPrompt,
    steps: steps(ran),
    out: (line) => lines.push(line),
  });
}

describe("a bot set up for <name>.vercel.app on a team whose only domain is a custom one", () => {
  it("on resume finds the custom domain, redeploys for it and moves both webhooks in place", async () => {
    const services = fakeServices();
    const dir = tempDir("botstack-domain-move-");
    await saveAnswers(dir, {
      ...publicAnswersFixture,
      selection: answers.selection,
    });
    await recordCreated(dir, "vercel", "vercelProject", "my-bot", "prj_1");

    const first: string[] = [];
    expect(await run(dir, [], first)).toEqual({ productionUrl: guessed });
    expect(services.envValue("BETTER_AUTH_URL")).toBe(guessed);
    expect(services.photon.webhooks.map((w) => w.url)).toEqual([
      `${guessed}/api/channels/photon`,
    ]);
    expect(services.composio.subscriptions.map((s) => s.webhook_url)).toEqual([
      `${guessed}/api/composio/triggers`,
    ]);
    const photonSecret = services.envValue("PHOTON_WEBHOOK_SECRET");
    const composioSecret = services.envValue("COMPOSIO_WEBHOOK_SECRET");
    const hookIds = [
      ...services.photon.webhooks.map((w) => w.id),
      ...services.composio.subscriptions.map((s) => s.id),
    ];

    services.world.domains = [
      { name: "my-bot.preview.example.com", verified: true },
    ];
    const ran: SetupStep[] = [];
    const lines: string[] = [];
    expect(await run(dir, ran, lines)).toEqual({ productionUrl: custom });

    expect(ran).toEqual(
      expect.arrayContaining(["vercel", "channels", "env", "deploy"]),
    );
    expect(ran.indexOf("env")).toBeLessThan(ran.indexOf("deploy"));
    expect(ran.indexOf("deploy")).toBeLessThan(ran.indexOf("webhooks"));
    expect(services.world.deploymentPosts).toBe(2);
    expect(services.envValue("BETTER_AUTH_URL")).toBe(custom);
    expect(services.photon.webhooks.map((w) => w.url)).toEqual([
      `${custom}/api/channels/photon`,
    ]);
    expect(services.composio.subscriptions.map((s) => s.webhook_url)).toEqual([
      `${custom}/api/composio/triggers`,
    ]);
    expect([
      ...services.photon.webhooks.map((w) => w.id),
      ...services.composio.subscriptions.map((s) => s.id),
    ]).toEqual(hookIds);
    expect(services.envValue("PHOTON_WEBHOOK_SECRET")).toBe(photonSecret);
    expect(services.envValue("COMPOSIO_WEBHOOK_SECRET")).toBe(composioSecret);
    expect(lines).toContain(`Your bot is live at ${custom}`);
    const state = await loadSetupState(dir, "deploy");
    expect(state?.redeployNeeded).not.toBe(true);
    expect(state?.resources.find((r) => r.kind === "deployment")?.url).toBe(
      custom,
    );

    const again: SetupStep[] = [];
    const againLines: string[] = [];
    await run(dir, again, againLines);
    expect(again).not.toContain("deploy");
    expect(againLines).toContain("✓ Deploy: already done");
    expect(services.world.deploymentPosts).toBe(2);
  });
});

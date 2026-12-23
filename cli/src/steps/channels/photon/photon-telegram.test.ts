import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../../errors.ts";
import { loadSetupState } from "../../../state/setup-state.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { photonSetup } from "./photon-setup.ts";
import {
  freshWorld,
  hookUrl,
  photonContext,
  setupLink,
} from "./photon-test-helpers.ts";

const waits = vi.hoisted((): number[] => []);
vi.mock("./_utils/wait-ms.ts", () => ({
  waitMs: async (ms: number) => {
    waits.push(ms);
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
  waits.length = 0;
});

const telegramCalls = (lines: string[]) =>
  lines.filter((line) => line.includes("/platforms/"));

const steps =
  "Open the link below on your phone (send it to yourself, for example by email or a note), then in the Telegram app tap Start, then Create bot. Telegram Web can't finish this step.";

/** Settles a promise that must reject, to its error. */
const failure = [
  (): Error => expect.unreachable("expected a failure"),
  (error: Error) => error,
] as const;

describe("photonSetup for Telegram", () => {
  it("connects Telegram only when picked", async () => {
    const imessage = await photonContext({ world: freshWorld() });
    const alone = await photonSetup("imessage").provision(imessage.context);
    expect(telegramCalls(imessage.lines())).toEqual([]);
    expect(alone.env).not.toHaveProperty("PHOTON_TELEGRAM_BOT_USERNAME");

    const world = freshWorld({ telegramFinishes: true });
    const run = await photonContext({ world });
    const provisioned = await photonSetup("telegram").provision(run.context);

    expect(telegramCalls(run.lines())).toEqual([
      "GET /v1/projects/pho_prj_1/platforms/resources?type=telegram_bot&state=unallocated,active&pageSize=10",
      "POST /v1/projects/pho_prj_1/platforms/telegram/bots",
      "GET /v1/projects/pho_prj_1/platforms/operations/pho_op_4",
    ]);
    expect(provisioned.env.PHOTON_TELEGRAM_BOT_USERNAME).toBe("my_bot");
    expect(run.logged.lines).toContain(steps);
    expect(run.logged.lines).toContain(setupLink);
    expect(run.logged.lines).toContain(
      "Waiting up to 60 minutes. Press Ctrl-C to stop; run setup again to continue.",
    );
    expect(waits).toEqual([5000]);
    const bot = (await loadSetupState(run.dir, "channels"))?.resources.find(
      (r) => r.kind === "telegramBot",
    );
    expect(bot).toMatchObject({ id: "pho_res_1", status: "created" });
  });

  it("continues a Telegram setup already in progress", async () => {
    const world = freshWorld({
      telegramSetup: { operationId: "pho_op_started", runningReads: 1 },
      telegramFinishes: true,
    });
    const run = await photonContext({ world });
    const provisioned = await photonSetup("telegram").provision(run.context);

    expect(telegramCalls(run.lines()).slice(1)).toEqual([
      "POST /v1/projects/pho_prj_1/platforms/telegram/bots",
      "GET /v1/projects/pho_prj_1/platforms/operations/pho_op_started",
      "GET /v1/projects/pho_prj_1/platforms/operations/pho_op_started",
    ]);
    expect(provisioned.env.PHOTON_TELEGRAM_BOT_USERNAME).toBe("my_bot");
    expect(world.made).toBe(3);
    expect(run.logged.lines).toContain(setupLink);
  });

  it("leaves the setup open when the wait is stopped", async () => {
    const world = freshWorld();
    const run = await photonContext({ world });
    const error = await photonSetup("telegram")
      .provision(run.context)
      .then(...failure);

    expect(error).toBeInstanceOf(SetupError);
    expect(error.message).toBe("The Telegram bot isn't set up yet");
    expect(waits.reduce((sum, ms) => sum + ms, 0)).toBe(60 * 60_000);
    expect(world.telegramSetup).toBeDefined();
    expect(run.saved.some((env) => "PHOTON_API_KEY" in env)).toBe(true);
  });

  it("under --yes with no terminal stops before starting a setup", async () => {
    const world = freshWorld({ telegramFinishes: true });
    const run = await photonContext({ world, yes: true });
    const error = await photonSetup("telegram")
      .provision(run.context)
      .then(...failure);

    expect(error instanceof SetupError && error.fix).toBe(
      "Run setup in a terminal, without --yes, to finish Telegram.",
    );
    expect(run.lines().some((l) => l.endsWith("/telegram/bots"))).toBe(false);
    expect(world.telegramSetup).toBeUndefined();
  });

  it("under --yes at a terminal waits for the bot", async () => {
    const world = freshWorld({ telegramFinishes: true });
    const run = await photonContext({ world, yes: true, terminal: true });
    const provisioned = await photonSetup("telegram").provision(run.context);
    expect(provisioned.env.PHOTON_TELEGRAM_BOT_USERNAME).toBe("my_bot");
  });

  it("finds a bot already connected without starting a setup", async () => {
    const world = freshWorld({
      telegramBot: { id: "pho_res_7", username: "older_bot" },
    });
    const run = await photonContext({ world });
    const provisioned = await photonSetup("telegram").provision(run.context);

    expect(provisioned.env.PHOTON_TELEGRAM_BOT_USERNAME).toBe("older_bot");
    expect(run.lines().some((l) => l.endsWith("/telegram/bots"))).toBe(false);
  });

  it("sets up the shared project once when both channels are picked", async () => {
    const world = freshWorld({ telegramFinishes: true });
    const run = await photonContext({ world });
    const telegram = await photonSetup("telegram").provision(run.context);
    const imessage = await photonSetup("imessage").provision(run.context);

    expect(
      run
        .lines()
        .filter((l) => l === "POST /v1/organizations/pho_org_1/projects"),
    ).toHaveLength(1);
    expect(world.webhooks).toHaveLength(1);
    expect(imessage.env.PHOTON_PROJECT_ID).toBe(telegram.env.PHOTON_PROJECT_ID);
  });
});

describe("photonSetup after deploy", () => {
  it("moves the webhook when the address changes", async () => {
    const world = freshWorld();
    const first = await photonContext({ world });
    const { env } = await photonSetup("imessage").provision(first.context);
    const after = await photonContext({ world, existingEnv: env });
    const confirmed = "https://my-bot-team.vercel.app";
    await photonSetup("imessage").connect({
      ...after.context,
      dir: first.dir,
      vercel: { ...after.context.vercel, productionUrl: confirmed },
    });

    const edit = after.calls.find((c) => c.method === "PATCH");
    expect(edit?.path).toBe(
      "/v1/projects/pho_prj_1/webhooks/destinations/pho_whd_3",
    );
    expect(edit?.body).toEqual({ url: `${confirmed}/api/channels/photon` });
    expect(world.webhooks.map((w) => w.url)).toEqual([
      `${confirmed}/api/channels/photon`,
    ]);
  });

  it("changes nothing when the webhook is already at the address", async () => {
    const world = freshWorld();
    const first = await photonContext({ world });
    const { env } = await photonSetup("imessage").provision(first.context);
    const after = await photonContext({ world, existingEnv: env });
    await photonSetup("imessage").connect({ ...after.context, dir: first.dir });

    expect(after.lines().some((l) => l.startsWith("PATCH "))).toBe(false);
    expect(world.webhooks.map((w) => w.url)).toEqual([hookUrl]);
    expect(after.logged.lines).toContain("✓ Photon webhook: already done");
  });

  it("stops when Photon no longer has the webhook", async () => {
    const world = freshWorld();
    const first = await photonContext({ world });
    const { env } = await photonSetup("imessage").provision(first.context);
    world.webhooks = [];
    const after = await photonContext({ world, existingEnv: env });
    const error = await photonSetup("imessage")
      .connect({ ...after.context, dir: first.dir })
      .then(...failure);

    expect(error).toBeInstanceOf(SetupError);
    expect(error.message).toBe("Photon no longer has the bot's webhook");
  });
});

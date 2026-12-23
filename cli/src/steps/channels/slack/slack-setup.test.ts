import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../../errors.ts";
import { loadSetupState, recordIntent } from "../../../state/setup-state.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { slackSetup } from "./slack-setup.ts";
import {
  apiKey,
  freshWorld,
  hookUrl,
  slackContext,
  type ComposioWorld,
} from "./slack-test-helpers.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

/** Settles a promise that must reject, to its error. */
const failure = [
  (): Error => expect.unreachable("expected a failure"),
  (error: Error) => error,
] as const;

const botScopes =
  "channels:history channels:read groups:history im:history im:read im:write chat:write users:read team:read reactions:write";
const userScopes =
  "identify channels:history groups:history im:history mpim:history channels:read groups:read im:read mpim:read search:read.public team:read";

const elsewhere = (over: Partial<ComposioWorld> = {}) =>
  freshWorld({
    subscriptions: [
      {
        id: "ws_other",
        webhook_url: "https://other-bot.vercel.app/api/composio/triggers",
        enabled_events: ["composio.trigger.message"],
        secret: "test-other-secret",
      },
    ],
    ...over,
  });

async function firstRun(world: ComposioWorld) {
  const run = await slackContext({ world });
  const provisioned = await slackSetup.provision(run.context);
  return { ...run, provisioned };
}

describe("slackSetup", () => {
  it("creates auth config and subscription on a fresh run", async () => {
    const { provisioned, writes, calls, dir, logged } =
      await firstRun(freshWorld());

    expect(writes().map((call) => [call.method, call.path])).toEqual([
      ["POST", "/api/v3/auth_configs"],
      ["POST", "/api/v3/webhook_subscriptions"],
    ]);
    expect(writes()[0]?.body).toEqual({
      toolkit: { slug: "slackbot" },
      auth_config: {
        type: "use_composio_managed_auth",
        name: "botstack-my-bot",
        credentials: {
          scopes: botScopes.split(" "),
          user_scopes: userScopes.split(" "),
        },
      },
    });
    expect(writes()[1]?.body).toEqual({
      webhook_url: hookUrl,
      enabled_events: ["composio.trigger.message"],
      version: "V3",
    });
    expect(calls.every((call) => call.apiKey === apiKey)).toBe(true);
    expect(provisioned).toEqual({
      changed: true,
      env: {
        COMPOSIO_SLACK_AUTH_CONFIG_ID: "ac_1",
        COMPOSIO_WEBHOOK_SECRET: "test-webhook-secret-2",
      },
    });
    expect(logged.secrets).toContain("test-webhook-secret-2");
    const resources = (await loadSetupState(dir, "channels"))?.resources;
    expect(
      resources?.map(({ kind, name, id, status }) => ({
        kind,
        name,
        id,
        status,
      })),
    ).toEqual([
      {
        kind: "composioAuthConfig",
        name: "botstack-my-bot",
        id: "ac_1",
        status: "created",
      },
      {
        kind: "composioWebhook",
        name: "my-bot-composio",
        id: "ws_2",
        status: "created",
      },
    ]);
  });

  it("already done on a re-run", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    const again = await slackContext({
      world,
      dir: first.dir,
      existingEnv: { COMPOSIO_API_KEY: apiKey, ...first.provisioned.env },
    });
    const provisioned = await slackSetup.provision(again.context);

    expect(provisioned).toEqual({ changed: false, env: first.provisioned.env });
    expect(again.writes()).toEqual([]);
    expect(again.logged.lines).toContain("✓ Slack: already done");
  });

  it("makes a new auth config when the recorded one is gone", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    world.authConfigs = [];
    const again = await slackContext({
      world,
      dir: first.dir,
      existingEnv: { COMPOSIO_API_KEY: apiKey, ...first.provisioned.env },
    });
    const provisioned = await slackSetup.provision(again.context);

    expect(provisioned.changed).toBe(true);
    expect(provisioned.env.COMPOSIO_SLACK_AUTH_CONFIG_ID).toBe("ac_3");
    expect(again.logged.lines).toContain(
      "Your Composio Slack auth config was gone, so setup made a new one.",
    );
  });

  it("finds the auth config a crash left between create and record", async () => {
    const world = freshWorld({
      authConfigs: [{ id: "ac_9", name: "botstack-my-bot" }],
    });
    const run = await slackContext({ world });
    await recordIntent(
      run.dir,
      "channels",
      "composioAuthConfig",
      "botstack-my-bot",
    );
    const provisioned = await slackSetup.provision(run.context);

    expect(provisioned.env.COMPOSIO_SLACK_AUTH_CONFIG_ID).toBe("ac_9");
    expect(run.writes().map((call) => call.path)).toEqual([
      "/api/v3/webhook_subscriptions",
    ]);
  });

  it("stops when the subscription points elsewhere", async () => {
    const run = await slackContext({ world: elsewhere() });
    const error = await slackSetup.provision(run.context).then(...failure);

    expect(error).toBeInstanceOf(SetupError);
    expect(error.message).toBe(
      "This Composio project already sends its webhooks to https://other-bot.vercel.app/api/composio/triggers. Use a Composio project of its own for this bot (new key in the keys step), or delete that subscription.",
    );
    expect(
      run.writes().filter((call) => call.path.includes("webhook")),
    ).toEqual([]);
  });

  it("takes it over with BOTSTACK_COMPOSIO_TAKE_WEBHOOK=1", async () => {
    const world = elsewhere();
    const run = await slackContext({
      world,
      env: { BOTSTACK_COMPOSIO_TAKE_WEBHOOK: "1" },
    });
    const provisioned = await slackSetup.provision(run.context);

    const patch = run.writes().find((call) => call.method === "PATCH");
    expect(patch?.path).toBe("/api/v3/webhook_subscriptions/ws_other");
    expect(patch?.body).toEqual({
      webhook_url: hookUrl,
      enabled_events: ["composio.trigger.message"],
    });
    expect(world.subscriptions).toHaveLength(1);
    expect(provisioned.env.COMPOSIO_WEBHOOK_SECRET).toBe("test-other-secret");
    expect(run.logged.lines).toContain(
      `This Composio project's webhooks now go to ${hookUrl}.`,
    );
    const record = (await loadSetupState(run.dir, "channels"))?.resources.find(
      (r) => r.kind === "composioWebhook",
    );
    expect(record?.id).toBe("ws_other");
    expect(record?.url).toBe(hookUrl);
  });

  it("reads the secret back when Vercel lacks it", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    const again = await slackContext({
      world,
      dir: first.dir,
      existingEnv: {
        COMPOSIO_API_KEY: apiKey,
        COMPOSIO_SLACK_AUTH_CONFIG_ID: "ac_1",
      },
    });
    const provisioned = await slackSetup.provision(again.context);

    expect(again.writes()).toEqual([]);
    expect(provisioned).toEqual({ changed: true, env: first.provisioned.env });
  });

  it("rotates the secret when Vercel lacks it", async () => {
    const world = freshWorld();
    const first = await firstRun(world);
    for (const subscription of world.subscriptions) subscription.secret = null;
    const again = await slackContext({
      world,
      dir: first.dir,
      existingEnv: {
        COMPOSIO_API_KEY: apiKey,
        COMPOSIO_SLACK_AUTH_CONFIG_ID: "ac_1",
      },
    });
    const provisioned = await slackSetup.provision(again.context);

    expect(again.writes().map((call) => call.path)).toEqual([
      "/api/v3/webhook_subscriptions/ws_2/rotate_secret",
    ]);
    expect(provisioned.changed).toBe(true);
    expect(provisioned.env.COMPOSIO_WEBHOOK_SECRET).toBe(
      "test-webhook-secret-3",
    );
    expect(again.logged.secrets).toContain("test-webhook-secret-3");
  });

  it("falls back to /api/v3.1 when /api/v3 isn't there", async () => {
    const run = await slackContext({ world: freshWorld({ onlyV31: true }) });
    const provisioned = await slackSetup.provision(run.context);

    expect(provisioned.env.COMPOSIO_SLACK_AUTH_CONFIG_ID).toBe("ac_1");
    expect(run.writes().map((call) => call.path)).toEqual([
      "/api/v3/auth_configs",
      "/api/v3.1/auth_configs",
      "/api/v3/webhook_subscriptions",
      "/api/v3.1/webhook_subscriptions",
    ]);
  });

  it("stops without naming the key when Composio refuses it", async () => {
    const run = await slackContext({ world: freshWorld({ refuse: 401 }) });
    const error = await slackSetup.provision(run.context).then(...failure);

    if (!(error instanceof SetupError)) throw error;
    expect(error.userMessage).toBe("Composio didn't accept the API key");
    expect([error.userMessage, error.why, error.fix].join(" ")).not.toContain(
      apiKey,
    );
  });

  it("stops when Vercel has no Composio key to read", async () => {
    const run = await slackContext({ world: freshWorld(), existingEnv: {} });
    const error = await slackSetup.provision(run.context).then(...failure);

    if (!(error instanceof SetupError)) throw error;
    expect(error.userMessage).toBe(
      "Setup couldn't read your Composio API key from the Vercel project",
    );
    expect(run.calls).toEqual([]);
  });
});

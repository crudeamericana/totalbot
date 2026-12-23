import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelModule, InboundMessage } from "~/modules/channels/types";
import { log } from "~/server/clients/log";
import { turnMaxDurationSeconds } from "~/server/clients/turn-limits";

const fakes = vi.hoisted(() => {
  const secret = "fake-composio-webhook-secret-for-tests";
  const env: { COMPOSIO_WEBHOOK_SECRET?: string } = {
    COMPOSIO_WEBHOOK_SECRET: secret,
  };
  const scheduled: (() => Promise<void>)[] = [];
  const handle = { current: async (_message: InboundMessage) => undefined };
  return { secret, env, scheduled, handle };
});
vi.mock("~/env", () => ({ env: fakes.env }));
// The real SDK verifier, offline: no telemetry or version check.
vi.mock("~/server/clients/composio", async () => {
  const { Composio } = await import("@composio/core");
  const client = new Composio({
    apiKey: "test-composio-key",
    allowTracking: false,
    disableVersionCheck: true,
  });
  return { composioClient: () => client };
});
vi.mock("~/modules/channels", () => ({
  channelModules: [
    {
      id: "slack",
      source: "composio",
      connectHint: "connect Slack in Settings",
      send: async () => undefined,
      connect: { kind: "link", createLink: async () => "https://example.com" },
      // Reads the SDK-normalized payload, as the real Slack module does.
      parse: async (event) =>
        "triggerSlug" in event &&
        event.triggerSlug === "SLACKBOT_CHANNEL_MESSAGE_RECEIVED" &&
        event.userId === "owner-1"
          ? {
              channel: "slack",
              externalId: "T0EXAMPLE:U0PERSON",
              ownerId: event.userId,
              text: "what's on today?",
              reply: {
                send: async () => undefined,
                typing: async () => undefined,
              },
            }
          : null,
    },
  ] satisfies ChannelModule[],
}));
vi.mock("~/server/db", () => ({
  db: {
    triggerSubscription: { findUnique: async () => null },
  },
}));
vi.mock("~/server/channels/receive-webhook-deps", async () => {
  const { createFakeRedis } = await import("~/server/testing/fake-redis");
  const { store } = createFakeRedis();
  return {
    defaultReceiveWebhookDeps: () => ({
      db: {},
      store,
      handle: (message: InboundMessage) => fakes.handle.current(message),
      after: (task: () => Promise<void>) => {
        fakes.scheduled.push(task);
      },
    }),
  };
});

const { maxDuration, POST } = await import("~/app/api/composio/triggers/route");

afterEach(() => {
  fakes.scheduled.length = 0;
  fakes.env.COMPOSIO_WEBHOOK_SECRET = fakes.secret;
  vi.restoreAllMocks();
});

const triggerBody = (triggerSlug = "SLACKBOT_CHANNEL_MESSAGE_RECEIVED") =>
  JSON.stringify({
    id: "evt_1",
    timestamp: "2026-12-17T12:00:00.000Z",
    type: "composio.trigger.message",
    metadata: {
      log_id: "log_example",
      trigger_slug: triggerSlug,
      trigger_id: "ti_example",
      connected_account_id: "ca_example",
      auth_config_id: "ac_example",
      user_id: "owner-1",
    },
    data: { channel: "C0CHANNEL", text: "<@U0BOT> what's on today?" },
  });

const expiredBody = JSON.stringify({
  id: "evt_2",
  timestamp: "2026-12-17T12:00:00.000Z",
  type: "composio.connected_account.expired",
  metadata: { project_id: "pr_example" },
  data: { id: "ca_example" },
});

const post = (input: { id: string; body?: string; secret?: string }) => {
  const body = input.body ?? triggerBody();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", input.secret ?? fakes.secret)
    .update(`${input.id}.${timestamp}.${body}`)
    .digest("base64");
  return POST(
    new Request("http://localhost/api/composio/triggers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": input.id,
        "webhook-timestamp": timestamp,
        "webhook-signature": `v1,${signature}`,
      },
      body,
    }),
  );
};

describe("POST /api/composio/triggers", () => {
  it("rejects an unsigned request with 401", async () => {
    const response = await post({
      id: "msg_unsigned",
      secret: "some-other-secret",
    });
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Invalid signature");
    expect(fakes.scheduled).toHaveLength(0);
  });

  it("answers 503 when the signing secret isn't configured", async () => {
    fakes.env.COMPOSIO_WEBHOOK_SECRET = undefined;
    const response = await post({ id: "msg_no_secret" });
    expect(response.status).toBe(503);
    expect(fakes.scheduled).toHaveLength(0);
  });

  it("answers 200 before the turn finishes", async () => {
    const turn = { finish: () => {} };
    const handle = vi.fn(
      () =>
        new Promise<undefined>((resolve) => {
          turn.finish = () => resolve(undefined);
        }),
    );
    fakes.handle.current = handle;
    const response = await post({ id: "msg_turn" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(fakes.scheduled).toHaveLength(1);

    const running = Promise.all(fakes.scheduled.map((task) => task()));
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "slack", ownerId: "owner-1" }),
    );
    turn.finish();
    await running;
  });

  it("dedupes on webhook-id", async () => {
    await post({ id: "msg_twice" });
    const again = await post({ id: "msg_twice" });
    expect(again.status).toBe(200);
    expect(fakes.scheduled).toHaveLength(1);
  });

  it("logs a non-Slack trigger and does nothing", async () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => true);
    const response = await post({
      id: "msg_github",
      body: triggerBody("GITHUB_COMMIT_EVENT"),
    });
    expect(response.status).toBe(200);
    expect(fakes.scheduled).toHaveLength(0);
    expect(info).toHaveBeenCalledWith(
      "Webhook event ignored: no channel handles it",
      {
        source: "composio",
        webhookId: "msg_github",
        event: "GITHUB_COMMIT_EVENT",
      },
    );
  });

  it("logs an event that isn't a trigger message and does nothing", async () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => true);
    const response = await post({ id: "msg_expired", body: expiredBody });
    expect(response.status).toBe(200);
    expect(fakes.scheduled).toHaveLength(0);
    expect(info).toHaveBeenCalledWith(
      "Composio webhook ignored: not a trigger message",
      { webhookId: "msg_expired", event: "composio.connected_account.expired" },
    );
  });

  it.each([
    ["a body that is not JSON", "{not json"],
    ["a body matching no payload version", JSON.stringify({ hello: "x" })],
  ])(
    "acknowledges a signed %s with 200 and runs nothing",
    async (_name, body) => {
      const info = vi.spyOn(log, "info").mockImplementation(() => true);
      const response = await post({ id: "msg_unreadable", body });
      expect(response.status).toBe(200);
      expect(fakes.scheduled).toHaveLength(0);
      expect(info).toHaveBeenCalledWith(
        "Composio webhook ignored: unreadable event",
        { webhookId: "msg_unreadable" },
      );
    },
  );

  it("rejects a non-numeric timestamp with 401", async () => {
    const response = await POST(
      new Request("http://localhost/api/composio/triggers", {
        method: "POST",
        headers: {
          "webhook-id": "msg_bad_time",
          "webhook-timestamp": "yesterday",
          "webhook-signature": "v1,abc",
        },
        body: triggerBody(),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("sets maxDuration", () => {
    expect(maxDuration).toBe(turnMaxDurationSeconds);
  });
});

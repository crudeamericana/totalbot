import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelModule, InboundMessage } from "~/modules/channels/types";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import { log } from "~/server/clients/log";
import { photonEvent } from "~/server/clients/photon/photon-event.schema";
import { createFakeRedis } from "~/server/testing/fake-redis";
import { createTestDb } from "~/server/testing/test-db";

const modules = vi.hoisted(() => {
  const inbound = (channel: "telegram" | "slack") => ({
    channel,
    externalId: "external-1",
    ownerId: null,
    text: "secret plans for tuesday",
    reply: { send: async () => undefined, typing: async () => undefined },
  });
  return { inbound };
});
// Fake modules, so the test holds whichever channels a pruned app keeps.
vi.mock("~/modules/channels", () => ({
  channelModules: [
    {
      id: "telegram",
      source: "photon",
      connectHint: "connect Telegram in Settings",
      send: async () => undefined,
      connect: { kind: "link", createLink: async () => "https://example.com" },
      parse: async (event) =>
        "type" in event && event.type === "message.received"
          ? modules.inbound("telegram")
          : null,
    },
    {
      id: "slack",
      source: "composio",
      connectHint: "connect Slack in Settings",
      send: async () => undefined,
      connect: { kind: "link", createLink: async () => "https://example.com" },
      parse: async (event) =>
        "triggerSlug" in event &&
        event.triggerSlug === "SLACKBOT_CHANNEL_MESSAGE_RECEIVED"
          ? modules.inbound("slack")
          : null,
    },
  ] satisfies ChannelModule[],
}));

const { receiveWebhook } = await import("~/server/channels/receive-webhook");

const testDatabase = await createTestDb();

afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await testDatabase.close();
});

const photonMessage = (type = "message.received") =>
  photonEvent.parse({ type, data: { object: {} } });

const composioTrigger = (triggerSlug: string): ComposioTriggerEvent => ({
  id: "ti_example",
  uuid: "ti_example",
  triggerSlug,
  toolkitSlug: "EXAMPLE",
  userId: "owner-1",
  payload: {},
  originalPayload: {},
  metadata: {
    id: "ti_example",
    uuid: "ti_example",
    toolkitSlug: "EXAMPLE",
    triggerSlug,
    triggerConfig: {},
    connectedAccount: {
      id: "ca_example",
      uuid: "ca_example",
      authConfigId: "ac_example",
      authConfigUUID: "ac_example",
      userId: "owner-1",
      status: "ACTIVE",
    },
  },
});

const setup = () => {
  const { store } = createFakeRedis();
  const scheduled: (() => Promise<void>)[] = [];
  const handle = vi.fn(async (_message: InboundMessage) => undefined);
  const deps = {
    db: testDatabase.db,
    store,
    handle,
    after: (task: () => Promise<void>) => {
      scheduled.push(task);
    },
  };
  const runScheduled = () => Promise.all(scheduled.map((task) => task()));
  return { store, handle, deps, scheduled, runScheduled };
};

describe("receiveWebhook", () => {
  it("schedules the parsed message for the handler", async () => {
    const { deps, handle, scheduled, runScheduled } = setup();
    await receiveWebhook(
      { source: "photon", event: photonMessage(), webhookId: "msg_1" },
      deps,
    );
    expect(handle).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(1);
    await runScheduled();
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "telegram" }),
    );
  });

  it("dedupes on webhook-id", async () => {
    const { deps, handle, store, runScheduled } = setup();
    const delivery = {
      source: "photon",
      event: photonMessage(),
      webhookId: "msg_1",
    } as const;
    await receiveWebhook(delivery, deps);
    await receiveWebhook(delivery, deps);
    await runScheduled();
    expect(handle).toHaveBeenCalledTimes(1);
    expect(await store.pTTL("botstack:webhook:photon:msg_1")).toBe(86_400_000);
  });

  it("keys dedupe by source", async () => {
    const { deps, handle, runScheduled } = setup();
    await receiveWebhook(
      { source: "photon", event: photonMessage(), webhookId: "msg_1" },
      deps,
    );
    await receiveWebhook(
      {
        source: "composio",
        event: composioTrigger("SLACKBOT_CHANNEL_MESSAGE_RECEIVED"),
        webhookId: "msg_1",
      },
      deps,
    );
    await runScheduled();
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it("ignores events no kept module parses", async () => {
    const { deps, handle, scheduled } = setup();
    await receiveWebhook(
      {
        source: "photon",
        event: photonMessage("space.created"),
        webhookId: "msg_2",
      },
      deps,
    );
    expect(scheduled).toHaveLength(0);
    expect(handle).not.toHaveBeenCalled();
  });

  it("tries only the modules of the event's source", async () => {
    const { deps, scheduled } = setup();
    // A Photon-shaped event sent to the Composio route matches no Composio module.
    await receiveWebhook(
      {
        source: "composio",
        event: composioTrigger("message.received"),
        webhookId: "msg_3",
      },
      deps,
    );
    expect(scheduled).toHaveLength(0);
  });

  it("logs a non-Slack trigger and does nothing", async () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => true);
    const { deps, scheduled, store } = setup();
    await receiveWebhook(
      {
        source: "composio",
        event: composioTrigger("GITHUB_COMMIT_EVENT"),
        webhookId: "msg_4",
      },
      deps,
    );
    expect(scheduled).toHaveLength(0);
    expect(info).toHaveBeenCalledWith(
      "Webhook event ignored: no channel handles it",
      { source: "composio", webhookId: "msg_4", event: "GITHUB_COMMIT_EVENT" },
    );
    expect(await store.get("botstack:webhook:composio:msg_4")).toBeNull();
  });

  it("never logs the message text", async () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => true);
    const { deps } = setup();
    const delivery = {
      source: "photon",
      event: photonMessage(),
      webhookId: "msg_5",
    } as const;
    await receiveWebhook(delivery, deps);
    await receiveWebhook(delivery, deps);
    expect(JSON.stringify(info.mock.calls)).not.toContain("secret plans");
  });
});

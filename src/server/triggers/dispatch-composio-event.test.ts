import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import { log } from "~/server/clients/log";
import { dispatchComposioEvent } from "~/server/triggers/dispatch-composio-event";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

const sendTriggerFired = vi.fn(async () => undefined);
const receiveWebhook = vi.fn(async () => undefined);
const now = () => new Date("2026-12-18T10:00:00.000Z");
const deps = { db, sendTriggerFired, receiveWebhook, now };

const eventFor = (
  overrides: Partial<ComposioTriggerEvent> = {},
): ComposioTriggerEvent => ({
  id: "ti_1",
  uuid: "uuid-1",
  triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
  toolkitSlug: "gmail",
  userId: "owner-1",
  payload: { subject: "Hello" },
  metadata: {
    id: "ti_1",
    uuid: "uuid-1",
    triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
    toolkitSlug: "gmail",
    triggerData: "",
    triggerConfig: {},
    connectedAccount: {
      id: "ca_1",
      uuid: "ca-uuid-1",
      authConfigId: "ac_1",
      authConfigUUID: "ac-uuid-1",
      userId: "owner-1",
      status: "ACTIVE",
    },
  },
  originalPayload: {},
  ...overrides,
});

beforeEach(async () => {
  await testDatabase.reset();
  sendTriggerFired.mockClear();
  receiveWebhook.mockClear();
  vi.restoreAllMocks();
  vi.spyOn(log, "info").mockImplementation(() => true);
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
  await db.bot.create({
    data: {
      id: "bot-1",
      ownerId: "owner-1",
      name: "Nova",
      nameKey: "nova",
      palette: "teal",
      shape: "ghost",
      isMain: true,
    },
  });
  await db.triggerSubscription.create({
    data: {
      id: "sub-1",
      botId: "bot-1",
      composioTriggerId: "ti_1",
      triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
      toolkitSlug: "gmail",
      name: "New Gmail message",
    },
  });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("dispatchComposioEvent", () => {
  it("queues an event for an enabled subscription and skips the channels", async () => {
    const result = await dispatchComposioEvent(
      { event: eventFor(), webhookId: "msg_1" },
      deps,
    );
    expect(result).toBe("queued");
    expect(sendTriggerFired).toHaveBeenCalledWith({
      subscriptionId: "sub-1",
      webhookId: "msg_1",
      receivedAt: "2026-12-18T10:00:00.000Z",
      event: {
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        payloadText: JSON.stringify({ subject: "Hello" }, null, 2),
      },
    });
    expect(receiveWebhook).not.toHaveBeenCalled();
  });

  it("drops an event for a disabled subscription", async () => {
    await db.triggerSubscription.update({
      where: { id: "sub-1" },
      data: { enabled: false },
    });
    const result = await dispatchComposioEvent(
      { event: eventFor(), webhookId: "msg_2" },
      deps,
    );
    expect(result).toBe("dropped");
    expect(sendTriggerFired).not.toHaveBeenCalled();
    expect(receiveWebhook).not.toHaveBeenCalled();
  });

  it("drops and logs an event whose user is not the bot's owner", async () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => true);
    const result = await dispatchComposioEvent(
      { event: eventFor({ userId: "someone-else" }), webhookId: "msg_3" },
      deps,
    );
    expect(result).toBe("dropped");
    expect(sendTriggerFired).not.toHaveBeenCalled();
    expect(receiveWebhook).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "Trigger event dropped: its user is not the bot's owner",
      expect.objectContaining({ subscriptionId: "sub-1", webhookId: "msg_3" }),
    );
  });

  it("hands an unmatched event to the channels", async () => {
    const event = eventFor({
      id: "ti_unknown",
      triggerSlug: "SLACKBOT_CHANNEL_MESSAGE_RECEIVED",
      toolkitSlug: "slackbot",
    });
    const result = await dispatchComposioEvent(
      { event, webhookId: "msg_4" },
      deps,
    );
    expect(result).toBe("channels");
    expect(receiveWebhook).toHaveBeenCalledWith({
      source: "composio",
      event,
      webhookId: "msg_4",
    });
    expect(sendTriggerFired).not.toHaveBeenCalled();
  });
});

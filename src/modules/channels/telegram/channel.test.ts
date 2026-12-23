import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { photonEvent } from "~/server/clients/photon/photon-event.schema";
import { createTestDb } from "~/server/testing/test-db";

const photon = vi.hoisted(() => {
  vi.stubEnv("PHOTON_TELEGRAM_BOT_USERNAME", "example_bot");
  return {
    sendPhotonText: vi.fn(async () => undefined),
    sendPhotonTyping: vi.fn(async () => undefined),
  };
});
vi.mock("~/server/clients/photon/send-photon-text", () => ({
  sendPhotonText: photon.sendPhotonText,
}));
vi.mock("~/server/clients/photon/send-photon-typing", () => ({
  sendPhotonTyping: photon.sendPhotonTyping,
}));

const { telegramChannel } = await import("~/modules/channels/telegram/channel");

const testDatabase = await createTestDb();
const deps = { db: testDatabase.db };

afterEach(() => vi.clearAllMocks());
afterAll(async () => {
  await testDatabase.close();
});

// Shaped like a live `message.received`, with ids replaced.
const messageObject = {
  id: "pho_msg_1",
  platform: "telegram",
  content: { type: "text", text: "Hi bot" },
  sentBy: {
    id: "pho_usr_person",
    handle: "123456789",
    kind: "human",
    displayName: "Test Person",
    metadata: {},
  },
  receivedBy: { id: "pho_usr_agent", handle: "987654321", kind: "agent" },
  space: { id: "pho_spc_1", type: "direct" },
  createdAt: "2026-12-17T12:00:00.000Z",
};

const event = (
  object: Record<string, object | string>,
  type = "message.received",
) =>
  photonEvent.parse({
    id: "pho_evt_1",
    type,
    apiVersion: "2026-07-01",
    source: "telegram.photon",
    createdAt: "2026-12-17T12:00:00.000Z",
    data: { object },
  });

describe("telegramChannel", () => {
  it("parses a person's text", async () => {
    const inbound = await telegramChannel.parse(event(messageObject), deps);
    expect(inbound).toMatchObject({
      channel: "telegram",
      externalId: "123456789",
      ownerId: null,
      text: "Hi bot",
    });
  });

  it("ignores non-human and non-text events", async () => {
    const spaceCreated = event(
      { id: "pho_spc_1", type: "direct", platform: "telegram" },
      "space.created",
    );
    const fromAgent = event({
      ...messageObject,
      sentBy: { ...messageObject.sentBy, kind: "agent" },
    });
    const attachment = event({
      ...messageObject,
      content: { type: "attachment", url: "https://example.com/a.png" },
    });
    for (const ignored of [spaceCreated, fromAgent, attachment]) {
      await expect(telegramChannel.parse(ignored, deps)).resolves.toBeNull();
    }
  });

  it("ignores a group chat's handle", async () => {
    const group = event({
      ...messageObject,
      sentBy: { ...messageObject.sentBy, handle: "chat:-100123456789" },
    });
    await expect(telegramChannel.parse(group, deps)).resolves.toBeNull();
  });

  it("ignores the other platform's event", async () => {
    const imessage = event({
      ...messageObject,
      platform: "imessage",
      sentBy: { ...messageObject.sentBy, handle: "+15550000000" },
    });
    await expect(telegramChannel.parse(imessage, deps)).resolves.toBeNull();
  });

  it("reply sends to the event's space as receivedBy", async () => {
    const inbound = await telegramChannel.parse(event(messageObject), deps);
    await inbound?.reply.typing();
    await inbound?.reply.send("Hello back");

    expect(photon.sendPhotonTyping).toHaveBeenCalledWith({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
    });
    expect(photon.sendPhotonText).toHaveBeenCalledWith({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
      text: "Hello back",
      limit: 4096,
    });
  });
});

describe("telegramChannel.connect", () => {
  it("links to the deployment's bot with a new code", async () => {
    const { db } = testDatabase;
    await db.user.create({
      data: { id: "owner-1", name: "One", email: "one@example.com" },
    });
    if (telegramChannel.connect.kind !== "link") throw new Error("not a link");
    const url = await telegramChannel.connect.createLink({
      db,
      ownerId: "owner-1",
      now: new Date(),
    });
    const { code } = await db.linkCode.findFirstOrThrow();
    expect(url).toBe(`https://t.me/example_bot?start=${code}`);
  });
});

describe("telegramChannel.send", () => {
  const link = (details: object | null) => ({
    id: "link-1",
    ownerId: "owner-1",
    channel: "telegram" as const,
    externalId: "123",
    details,
    linkedAt: new Date(),
  });

  it("sends to the saved address", async () => {
    const address = { spaceId: "pho_spc_1", senderId: "pho_usr_agent" };
    await telegramChannel.send({
      link: link({ channel: "telegram", displayName: null, address: address }),
      text: "Chef: Tonight, salmon.",
      botName: "Chef",
    });
    expect(photon.sendPhotonText).toHaveBeenCalledWith({
      ...address,
      text: "Chef: Tonight, salmon.",
      limit: 4096,
    });
  });

  it("asks the person to message the bot when no address is saved", async () => {
    await expect(
      telegramChannel.send({
        link: link(null),
        text: "Hi",
        botName: "Nova",
      }),
    ).rejects.toMatchObject({
      _tag: "ChannelAddressMissingError",
      userMessage:
        "Message Nova on Telegram once, then this routine can reach you there.",
    });
    expect(photon.sendPhotonText).not.toHaveBeenCalled();
  });

  it("saves the address of an inbound message", async () => {
    const inbound = await telegramChannel.parse(event(messageObject), deps);
    expect(inbound?.address).toEqual({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
    });
  });
});

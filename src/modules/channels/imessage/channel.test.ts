import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { photonEvent } from "~/server/clients/photon/photon-event.schema";
import { createTestDb } from "~/server/testing/test-db";

const photon = vi.hoisted(() => ({
  sendPhotonText: vi.fn(async () => undefined),
  sendPhotonTyping: vi.fn(async () => undefined),
}));
vi.mock("~/server/clients/photon/send-photon-text", () => ({
  sendPhotonText: photon.sendPhotonText,
}));
vi.mock("~/server/clients/photon/send-photon-typing", () => ({
  sendPhotonTyping: photon.sendPhotonTyping,
}));

const { imessageChannel } = await import("~/modules/channels/imessage/channel");

const testDatabase = await createTestDb();
const deps = { db: testDatabase.db };

afterEach(() => vi.clearAllMocks());
afterAll(async () => {
  await testDatabase.close();
});

// Shaped like a live `message.received`, with ids and numbers replaced.
const messageObject = {
  id: "pho_msg_1",
  platform: "imessage",
  content: { type: "text", text: "Hi bot" },
  sentBy: {
    id: "pho_usr_person",
    handle: "+15550000000",
    kind: "human",
    metadata: {},
  },
  receivedBy: { id: "pho_usr_agent", handle: "+15550000001", kind: "agent" },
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
    source: "imessage.photon",
    createdAt: "2026-12-17T12:00:00.000Z",
    data: { object },
  });

describe("imessageChannel", () => {
  it("parses a person's text", async () => {
    const inbound = await imessageChannel.parse(event(messageObject), deps);
    expect(inbound).toMatchObject({
      channel: "imessage",
      externalId: "+15550000000",
      ownerId: null,
      text: "Hi bot",
    });
  });

  it("ignores non-human and non-text events", async () => {
    const spaceCreated = event(
      { id: "pho_spc_1", type: "direct", platform: "imessage" },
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
    const blank = event({
      ...messageObject,
      content: { type: "text", text: "   " },
    });
    for (const ignored of [spaceCreated, fromAgent, attachment, blank]) {
      await expect(imessageChannel.parse(ignored, deps)).resolves.toBeNull();
    }
  });

  it("ignores the other platform's event", async () => {
    const telegram = event({
      ...messageObject,
      platform: "telegram",
      sentBy: { ...messageObject.sentBy, handle: "123456789" },
    });
    await expect(imessageChannel.parse(telegram, deps)).resolves.toBeNull();
  });

  it("reply sends to the event's space as receivedBy", async () => {
    const inbound = await imessageChannel.parse(event(messageObject), deps);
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
      limit: 4000,
    });
  });
});

describe("imessageChannel.connect", () => {
  it("connects with the person's phone number", () => {
    expect(imessageChannel.connect).toEqual({ kind: "phone" });
  });
});

describe("imessageChannel.send", () => {
  const link = (details: object | null) => ({
    id: "link-1",
    ownerId: "owner-1",
    channel: "imessage" as const,
    externalId: "123",
    details,
    linkedAt: new Date(),
  });

  it("sends to the saved address", async () => {
    const address = { spaceId: "pho_spc_1", senderId: "pho_usr_agent" };
    await imessageChannel.send({
      link: link({
        channel: "imessage",
        assignmentId: "a_1",
        botNumber: "+14155550100",
        address: address,
      }),
      text: "Chef: Tonight, salmon.",
      botName: "Chef",
    });
    expect(photon.sendPhotonText).toHaveBeenCalledWith({
      ...address,
      text: "Chef: Tonight, salmon.",
      limit: 4000,
    });
  });

  it("asks the person to message the bot when no address is saved", async () => {
    await expect(
      imessageChannel.send({
        link: link(null),
        text: "Hi",
        botName: "Nova",
      }),
    ).rejects.toMatchObject({
      _tag: "ChannelAddressMissingError",
      userMessage:
        "Message Nova on iMessage once, then this routine can reach you there.",
    });
    expect(photon.sendPhotonText).not.toHaveBeenCalled();
  });

  it("saves the address of an inbound message", async () => {
    const inbound = await imessageChannel.parse(event(messageObject), deps);
    expect(inbound?.address).toEqual({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
    });
  });
});

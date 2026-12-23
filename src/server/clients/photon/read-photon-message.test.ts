import { describe, expect, it } from "vitest";
import { readPhotonMessage } from "~/server/clients/photon/read-photon-message";

const messageObject = {
  platform: "imessage",
  content: { type: "text", text: "  Hi bot \n" },
  sentBy: { id: "pho_usr_person", handle: "+15550000000", kind: "human" },
  receivedBy: { id: "pho_usr_agent" },
  space: { id: "pho_spc_1" },
};

const event = (object: object, type = "message.received") => ({
  type,
  data: { object },
});

describe("readPhotonMessage", () => {
  it("reads a person's text on the platform, trimmed", () => {
    expect(readPhotonMessage(event(messageObject), "imessage")).toEqual({
      handle: "+15550000000",
      text: "Hi bot",
      spaceId: "pho_spc_1",
      agentId: "pho_usr_agent",
    });
  });

  it("returns null for another event, platform, sender kind or content", () => {
    for (const ignored of [
      event(messageObject, "space.created"),
      event({ ...messageObject, platform: "telegram" }),
      event({
        ...messageObject,
        sentBy: { ...messageObject.sentBy, kind: "agent" },
      }),
      event({ ...messageObject, content: { type: "attachment" } }),
      event({ ...messageObject, content: { type: "text", text: " " } }),
      { triggerSlug: "SLACKBOT_CHANNEL_MESSAGE_RECEIVED" },
    ]) {
      expect(readPhotonMessage(ignored, "imessage")).toBeNull();
    }
  });
});

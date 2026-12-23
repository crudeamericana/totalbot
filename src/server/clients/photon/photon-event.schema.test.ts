import { describe, expect, it } from "vitest";
import { photonEvent } from "~/server/clients/photon/photon-event.schema";

describe("photonEvent", () => {
  it("reads a message.received event's fields", () => {
    const event = photonEvent.parse({
      id: "pho_evt_1",
      type: "message.received",
      apiVersion: "2026-07-01",
      source: "imessage.photon",
      data: {
        object: {
          platform: "imessage",
          content: { type: "text", text: "Hi bot" },
          sentBy: {
            id: "pho_usr_person",
            handle: "+15550000000",
            kind: "human",
            metadata: { note: "kept" },
          },
          receivedBy: { id: "pho_usr_agent" },
          space: { id: "pho_spc_1" },
        },
      },
    });
    expect(event.data.object?.sentBy?.handle).toBe("+15550000000");
    expect(event.data.object?.space?.id).toBe("pho_spc_1");
    expect(event.source).toBe("imessage.photon");
  });

  it("parses other events too", () => {
    expect(
      photonEvent.safeParse({
        type: "space.created",
        data: { object: { id: "pho_spc_1", type: "direct" } },
      }).success,
    ).toBe(true);
  });

  it("rejects a body that isn't an event", () => {
    expect(photonEvent.safeParse({ hello: "world" }).success).toBe(false);
  });
});

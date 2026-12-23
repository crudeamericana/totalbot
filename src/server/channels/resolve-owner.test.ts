import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resolveOwner } from "~/server/channels/resolve-owner";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, ownerId } = agentTest;

beforeEach(async () => {
  await agentTest.seed();
  await db.channelLink.create({
    data: { ownerId, channel: "imessage", externalId: "+15550100" },
  });
});

afterAll(async () => {
  await agentTest.close();
});

describe("resolveOwner", () => {
  it("finds the owner of a linked sender", async () => {
    expect(
      await resolveOwner(db, { channel: "imessage", externalId: "+15550100" }),
    ).toMatchObject({ ownerId, details: null });
  });

  it("reports an unlinked sender, even one linked on another channel", async () => {
    expect(
      await resolveOwner(db, { channel: "telegram", externalId: "+15550100" }),
    ).toEqual({ unlinked: true });
  });
});

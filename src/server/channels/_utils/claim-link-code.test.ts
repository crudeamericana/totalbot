import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { claimLinkCode } from "~/server/channels/_utils/claim-link-code";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, ownerId } = agentTest;
const now = new Date("2026-12-17T12:00:00Z");
const expired =
  "That link has expired. Open Settings and tap Open in Telegram again.";

beforeEach(async () => {
  await agentTest.seed();
  await db.linkCode.create({
    data: {
      code: "code-1",
      ownerId,
      channel: "telegram",
      expiresAt: new Date(now.getTime() + 60_000),
    },
  });
});

afterAll(async () => {
  await agentTest.close();
});

describe("claimLinkCode", () => {
  it("cannot be reused once claimed", async () => {
    const claim = { code: "code-1", externalId: "2002", now };
    expect(await claimLinkCode(db, claim)).toBe(
      "Connected. Message me any time.",
    );
    expect(await claimLinkCode(db, { ...claim, externalId: "3003" })).toBe(
      expired,
    );
    expect(await db.channelLink.count()).toBe(1);
  });

  it("only one of two claims at once links", async () => {
    const replies = await Promise.all([
      claimLinkCode(db, { code: "code-1", externalId: "2002", now }),
      claimLinkCode(db, { code: "code-1", externalId: "3003", now }),
    ]);
    expect(replies.sort()).toEqual(
      ["Connected. Message me any time.", expired].sort(),
    );
    expect(await db.channelLink.count()).toBe(1);
  });

  it("ignores a code made for another channel", async () => {
    await db.linkCode.update({
      where: { code: "code-1" },
      data: { channel: "imessage" },
    });
    expect(
      await claimLinkCode(db, { code: "code-1", externalId: "2002", now }),
    ).toBe(expired);
  });

  it("says Connected again for an account already linked to the same owner", async () => {
    await db.channelLink.create({
      data: { ownerId, channel: "telegram", externalId: "2002" },
    });
    expect(
      await claimLinkCode(db, { code: "code-1", externalId: "2002", now }),
    ).toBe("Connected. Message me any time.");
    expect(await db.linkCode.count()).toBe(0);
    expect(await db.channelLink.count()).toBe(1);
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules: fakeChannelModules };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  keepFakeChannels(["imessage", "slack", "telegram"]);
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});
afterAll(async () => {
  await testDatabase.close();
});

const linkSlack = (slackUserId: string | null) =>
  db.channelLink.create({
    data: {
      ownerId: "owner-1",
      channel: "slack",
      externalId:
        slackUserId === null
          ? "T0EXAMPLE:pending:ca_example"
          : `T0EXAMPLE:${slackUserId}`,
      details: {
        channel: "slack",
        connectedAccountId: "ca_example",
        triggerId: "ti_example",
        teamId: "T0EXAMPLE",
        slackUserId,
        botUserId: "U0BOT",
        teamName: "Example Team",
      },
    },
  });

const newCode = () =>
  createTestCaller({ db, userId: "owner-1" }).channels.slackLinkCode();

describe("channels.slackLinkCode", () => {
  it("replaces the waiting link's code with a new one", async () => {
    await linkSlack(null);
    await db.linkCode.create({
      data: {
        code: "old_code_0000000",
        ownerId: "owner-1",
        channel: "slack",
        expiresAt: new Date(Date.now() - 1),
      },
    });
    const { code } = await newCode();
    expect(code).toMatch(/^[\w-]{16}$/);
    expect(await db.linkCode.findMany()).toEqual([
      {
        code,
        ownerId: "owner-1",
        channel: "slack",
        expiresAt: expect.any(Date),
      },
    ]);
  });

  it.each([
    ["no Slack link", false],
    ["a claimed Slack link", true],
  ])("refuses with %s", async (_case, linked) => {
    if (linked) await linkSlack("U0PERSON");
    await expect(newCode()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "No Slack connection is waiting for a code. Reload Settings to see its state.",
    });
    expect(await db.linkCode.count()).toBe(0);
  });

  it("refuses when this app has no Slack", async () => {
    keepFakeChannels(["telegram"]);
    await linkSlack(null);
    await expect(newCode()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "Slack isn't set up for this app. Run python setup.py again from your downloaded Totalbot folder to add it.",
    });
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.slackLinkCode(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

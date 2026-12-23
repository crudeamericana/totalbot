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
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
});

afterAll(async () => {
  await testDatabase.close();
});

const slackDetails = {
  channel: "slack",
  connectedAccountId: "ca_example",
  triggerId: "ti_example",
  teamId: "T0EXAMPLE",
  slackUserId: "U0PERSON",
  botUserId: "U0BOT",
  teamName: "Example Team",
  userName: "Ada",
};

describe("channels.list", () => {
  it("shows each kept channel, connected or not", async () => {
    await db.channelLink.createMany({
      data: [
        {
          ownerId: "owner-1",
          channel: "slack",
          externalId: "T0EXAMPLE:U0PERSON",
          details: slackDetails,
        },
        {
          ownerId: "owner-1",
          channel: "imessage",
          externalId: "+15550000000",
          details: {
            channel: "imessage",
            assignmentId: "pho_asg_1",
            botNumber: "+15550000001",
          },
        },
        {
          ownerId: "owner-2",
          channel: "telegram",
          externalId: "123456789",
          details: { channel: "telegram", displayName: "Two" },
        },
      ],
    });
    const result = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.list();
    expect(result).toEqual({
      channels: [
        {
          id: "imessage",
          connected: {
            label: "+15550000000",
            detail:
              "Text your bot at +15550000001. Text it first; it can't text you before you do.",
          },
        },
        {
          id: "slack",
          connected: {
            label: "Ada in Example Team",
            detail:
              "Connected. Invite the bot to a channel with /invite @Composio, then @mention it.",
          },
        },
        { id: "telegram", connected: null },
      ],
    });
  });

  it("names who claimed a Slack link by their Slack user id when no name is known", async () => {
    await db.channelLink.create({
      data: {
        ownerId: "owner-1",
        channel: "slack",
        externalId: "T0EXAMPLE:U0PERSON",
        details: { ...slackDetails, userName: null },
      },
    });
    const { channels } = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.list();
    expect(
      channels.find((channel) => channel.id === "slack")?.connected?.label,
    ).toBe("Slack user U0PERSON in Example Team");
  });

  it("labels Telegram with the display name", async () => {
    await db.channelLink.create({
      data: {
        ownerId: "owner-1",
        channel: "telegram",
        externalId: "123456789",
        details: { channel: "telegram", displayName: "Ada L" },
      },
    });
    const { channels } = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.list();
    expect(channels.find((channel) => channel.id === "telegram")).toEqual({
      id: "telegram",
      connected: { label: "Ada L", detail: "Message your bot any time." },
    });
  });

  it("shows a waiting Slack link with its live code, and no code once it expired", async () => {
    await db.channelLink.create({
      data: {
        ownerId: "owner-1",
        channel: "slack",
        externalId: "T0EXAMPLE:pending:ca_example",
        details: { ...slackDetails, slackUserId: null, botName: "composio" },
      },
    });
    const code = await db.linkCode.create({
      data: {
        code: "live_code_000000",
        ownerId: "owner-1",
        channel: "slack",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const slackView = async () =>
      (
        await createTestCaller({ db, userId: "owner-1" }).channels.list()
      ).channels.find((channel) => channel.id === "slack");
    expect(await slackView()).toEqual({
      id: "slack",
      connected: {
        label: "Waiting for your code in Example Team",
        detail:
          "In a Slack channel the bot is in (invite it with /invite first), type @ and pick the bot from Slack's list, then type link and this code. It works once and expires in 10 minutes.",
      },
      pending: { botName: "composio", code: "live_code_000000" },
    });
    await db.linkCode.update({
      where: { code: code.code },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    expect((await slackView())?.pending).toEqual({
      botName: "composio",
      code: null,
    });
  });

  it("list hides pruned channels", async () => {
    keepFakeChannels(["telegram"]);
    await db.channelLink.create({
      data: {
        ownerId: "owner-1",
        channel: "slack",
        externalId: "T0EXAMPLE:U0PERSON",
        details: slackDetails,
      },
    });
    const result = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.list();
    expect(result).toEqual({ channels: [{ id: "telegram", connected: null }] });
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.list(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { fakeSlackComposio as composio } from "~/server/testing/fake-slack-composio";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/composio", async () => {
  const { fakeSlackComposio } =
    await import("~/server/testing/fake-slack-composio");
  return { composioClient: fakeSlackComposio.client };
});
vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules: fakeChannelModules };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;
const tenMinutes = 10 * 60 * 1000;

beforeEach(async () => {
  await testDatabase.reset();
  composio.reset();
  keepFakeChannels(["imessage", "slack", "telegram"]);
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});
afterAll(async () => {
  await testDatabase.close();
});

const finish = () =>
  createTestCaller({ db, userId: "owner-1" }).channels.finishSlack();

describe("channels.finishSlack", () => {
  it("links the connection as waiting for its code, with a new Slack code", async () => {
    const before = Date.now();
    const result = await finish();
    const { code, expiresAt } = await db.linkCode.findFirstOrThrow({
      where: { ownerId: "owner-1", channel: "slack" },
    });
    expect(result).toEqual({
      id: "slack",
      connected: {
        label: "Waiting for your code in Example Team",
        detail:
          "In a Slack channel the bot is in (invite it with /invite first), type @ and pick the bot from Slack's list, then type link and this code. It works once and expires in 10 minutes.",
      },
      pending: { botName: "composio", code },
    });
    expect(code).toMatch(/^[\w-]{16}$/);
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + tenMinutes);
    expect(composio.listAccounts).toHaveBeenCalledWith({
      userIds: ["owner-1"],
      toolkitSlugs: ["slackbot"],
      authConfigIds: ["ac_example"],
      statuses: ["ACTIVE"],
    });
    expect(composio.execute.mock.calls).toEqual([
      [
        "SLACKBOT_TEST_AUTH",
        {
          userId: "owner-1",
          connectedAccountId: "ca_new",
          arguments: {},
          dangerouslySkipVersionCheck: true,
        },
      ],
    ]);
    expect(composio.createTrigger).toHaveBeenCalledWith(
      "owner-1",
      "SLACKBOT_CHANNEL_MESSAGE_RECEIVED",
      {
        connectedAccountId: "ca_new",
        triggerConfig: { is_bot_message: false },
      },
    );
    expect(await db.channelLink.findFirstOrThrow()).toMatchObject({
      ownerId: "owner-1",
      channel: "slack",
      externalId: "T0EXAMPLE:pending:ca_new",
      details: {
        channel: "slack",
        connectedAccountId: "ca_new",
        triggerId: "ti_new",
        teamId: "T0EXAMPLE",
        slackUserId: null,
        botUserId: "U0BOT",
        botName: "composio",
        teamName: "Example Team",
        userName: null,
      },
    });
  });

  it("calls the bot 'your bot' when Slack doesn't name it", async () => {
    const { user: _user, ...unnamed } = composio.slackAuthTest;
    composio.execute.mockResolvedValueOnce({
      data: unnamed,
      error: null,
      successful: true,
    });
    await expect(finish()).resolves.toMatchObject({
      pending: { botName: "your bot" },
    });
  });

  it("uses the newest active connection under this app's auth config", async () => {
    composio.listAccounts.mockResolvedValueOnce({
      items: [
        composio.account("ca_old", "2026-12-01T00:00:00Z"),
        composio.account("ca_new", "2026-12-10T00:00:00Z"),
        composio.account(
          "ca_elsewhere",
          "2026-12-17T00:00:00Z",
          "ac_other_app",
        ),
      ],
    });
    await finish();
    expect(composio.createTrigger).toHaveBeenCalledWith(
      "owner-1",
      "SLACKBOT_CHANNEL_MESSAGE_RECEIVED",
      expect.objectContaining({ connectedAccountId: "ca_new" }),
    );
  });

  it("says Slack didn't finish when there is no active connection", async () => {
    composio.listAccounts.mockResolvedValueOnce({ items: [] });
    await expect(finish()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "Slack didn't finish connecting. Choose Connect Slack and try again.",
    });
    expect(await db.channelLink.count()).toBe(0);
  });

  it.each([
    ["the identity tool fails", { data: {}, error: "x", successful: false }],
    [
      "the bot's identity has no user id",
      { data: { team_id: "T0EXAMPLE" }, error: null, successful: true },
    ],
  ])("saves nothing when %s", async (_case, result) => {
    composio.execute.mockResolvedValueOnce(result);
    await expect(finish()).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message:
        "Couldn't read your Slack account. Choose Connect Slack and try again.",
    });
    expect(composio.createTrigger).not.toHaveBeenCalled();
    expect(await db.channelLink.count()).toBe(0);
    expect(await db.linkCode.count()).toBe(0);
  });

  it("refuses when this app has no Slack", async () => {
    keepFakeChannels(["imessage"]);
    await expect(finish()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    expect(composio.listAccounts).not.toHaveBeenCalled();
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.finishSlack(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

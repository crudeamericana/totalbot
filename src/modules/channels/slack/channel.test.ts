import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import { createTestDb } from "~/server/testing/test-db";

const composio = vi.hoisted(() => {
  vi.stubEnv("COMPOSIO_SLACK_AUTH_CONFIG_ID", "ac_example");
  vi.stubEnv("BETTER_AUTH_URL", "https://bot.example.com");
  return {
    list: vi.fn(async (_query: object) => ({ items: [] })),
    link: vi.fn(
      async (_userId: string, _authConfigId: string, _options: object) => ({
        id: "ca_new",
        redirectUrl: "https://connect.composio.dev/link/lk_example",
      }),
    ),
    execute: vi.fn(
      async (
        _slug: string,
        _body: object,
      ): Promise<{
        data: object;
        error: string | null;
        successful: boolean;
      }> => ({
        data: {},
        error: null,
        successful: true,
      }),
    ),
  };
});
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({
    tools: { execute: composio.execute },
    connectedAccounts: { link: composio.link, list: composio.list },
  }),
}));

const { slackChannel } = await import("~/modules/channels/slack/channel");

const testDatabase = await createTestDb();
const { db } = testDatabase;
const deps = { db };
const slackDetails = {
  channel: "slack",
  connectedAccountId: "ca_example",
  triggerId: "ti_example",
  teamId: "T0EXAMPLE",
  slackUserId: "U0PERSON",
  botUserId: "U0BOT",
  teamName: "Example",
  userName: "person",
};

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
  await db.channelLink.create({
    data: {
      ownerId: "owner-1",
      channel: "slack",
      externalId: "T0EXAMPLE:U0PERSON",
      details: slackDetails,
    },
  });
});
afterEach(() => vi.clearAllMocks());
afterAll(async () => {
  await testDatabase.close();
});

// A live `composio.trigger.message`, ids replaced, as the SDK's verifier normalizes it.
const messageData = {
  channel: "C0CHANNEL",
  channel_type: "channel",
  text: "<@U0BOT> what's on my calendar today?",
  ts: "1765900000.000100",
  thread_ts: null,
  user: "U0PERSON",
  team_id: "T0EXAMPLE",
  bot_id: null,
};

const event = (
  data: Record<string, string | null>,
  triggerSlug = "SLACKBOT_CHANNEL_MESSAGE_RECEIVED",
): ComposioTriggerEvent => ({
  id: "ti_example",
  uuid: "ti_example",
  triggerSlug,
  toolkitSlug: "SLACKBOT",
  userId: "owner-1",
  payload: data,
  originalPayload: data,
  metadata: {
    id: "ti_example",
    uuid: "ti_example",
    toolkitSlug: "SLACKBOT",
    triggerSlug,
    triggerConfig: {},
    connectedAccount: {
      id: "ca_example",
      uuid: "ca_example",
      authConfigId: "ac_example",
      authConfigUUID: "ac_example",
      userId: "owner-1",
      status: "ACTIVE",
    },
  },
});

const sentArguments = () => composio.execute.mock.calls.map(([, body]) => body);

describe("slackChannel", () => {
  it("answers the connected person's mention", async () => {
    const inbound = await slackChannel.parse(event(messageData), deps);
    expect(inbound).toMatchObject({
      channel: "slack",
      externalId: "T0EXAMPLE:U0PERSON",
      ownerId: "owner-1",
      text: "what's on my calendar today?",
    });
  });

  it("ignores a message without a mention", async () => {
    const plain = event({ ...messageData, text: "what's on my calendar?" });
    await expect(slackChannel.parse(plain, deps)).resolves.toBeNull();
  });

  it("ignores a bare mention", async () => {
    const bare = event({ ...messageData, text: " <@U0BOT> " });
    await expect(slackChannel.parse(bare, deps)).resolves.toBeNull();
  });

  it("ignores another person's message", async () => {
    const other = event({ ...messageData, user: "U0SOMEONE" });
    await expect(slackChannel.parse(other, deps)).resolves.toBeNull();
  });

  it("passes on anyone's mention on a link waiting for its code, with who sent it", async () => {
    await db.channelLink.updateMany({
      data: {
        externalId: "T0EXAMPLE:pending:ca_example",
        details: { ...slackDetails, slackUserId: null },
      },
    });
    const claim = event({ ...messageData, text: "<@U0BOT> link abc" });
    await expect(slackChannel.parse(claim, deps)).resolves.toMatchObject({
      externalId: "T0EXAMPLE:pending:ca_example",
      ownerId: "owner-1",
      text: "link abc",
      pending: {
        senderId: "U0PERSON",
        senderExternalId: "T0EXAMPLE:U0PERSON",
        thread: "C0CHANNEL:1765900000.000100",
        mentioned: true,
      },
    });
  });

  it("passes on an unmentioned post on a waiting link, so a code in it is spent", async () => {
    await db.channelLink.updateMany({
      data: {
        externalId: "T0EXAMPLE:pending:ca_example",
        details: { ...slackDetails, slackUserId: null },
      },
    });
    const plain = event({ ...messageData, text: "@composio link abc" });
    await expect(slackChannel.parse(plain, deps)).resolves.toMatchObject({
      text: "@composio link abc",
      pending: { senderId: "U0PERSON", mentioned: false },
    });
  });

  it("doesn't mark a claimed link's message as waiting", async () => {
    const inbound = await slackChannel.parse(event(messageData), deps);
    expect(inbound?.pending).toBeUndefined();
  });

  it("ignores the bot's own Slack message", async () => {
    const own = event({ ...messageData, bot_id: "B0BOT" });
    await expect(slackChannel.parse(own, deps)).resolves.toBeNull();
  });

  it("ignores another trigger slug", async () => {
    const other = event(messageData, "GITHUB_COMMIT_EVENT");
    await expect(slackChannel.parse(other, deps)).resolves.toBeNull();
  });

  it("ignores a connection that isn't the owner's Slack link", async () => {
    await db.channelLink.deleteMany();
    await expect(
      slackChannel.parse(event(messageData), deps),
    ).resolves.toBeNull();
  });

  it("replies in the thread of the mention", async () => {
    const inbound = await slackChannel.parse(event(messageData), deps);
    await inbound?.reply.typing();
    await inbound?.reply.send("Two meetings.");

    expect(composio.execute).toHaveBeenCalledWith("SLACKBOT_SEND_MESSAGE", {
      userId: "owner-1",
      connectedAccountId: "ca_example",
      arguments: {
        channel: "C0CHANNEL",
        thread_ts: "1765900000.000100",
        markdown_text: "Two meetings.",
      },
      dangerouslySkipVersionCheck: true,
    });
    expect(composio.execute).toHaveBeenCalledTimes(1);
  });

  it("replies in the existing thread", async () => {
    const reply = event({ ...messageData, thread_ts: "1765800000.000200" });
    const inbound = await slackChannel.parse(reply, deps);
    await inbound?.reply.send("Two meetings.");

    expect(sentArguments()).toMatchObject([
      { arguments: { thread_ts: "1765800000.000200" } },
    ]);
  });

  it("splits a long reply", async () => {
    const inbound = await slackChannel.parse(event(messageData), deps);
    const first = "a".repeat(2500);
    const second = "b".repeat(2500);
    await inbound?.reply.send(`${first}\n\n${second}`);

    expect(sentArguments()).toMatchObject([
      { arguments: { markdown_text: first } },
      { arguments: { markdown_text: second } },
    ]);
  });

  it("fails the send when Slack refuses it", async () => {
    composio.execute.mockResolvedValueOnce({
      data: {},
      error: "not_in_channel",
      successful: false,
    });
    const inbound = await slackChannel.parse(event(messageData), deps);
    await expect(inbound?.reply.send("Two meetings.")).rejects.toMatchObject({
      _tag: "SlackReplyError",
    });
  });
});

describe("slackChannel.connect", () => {
  it("links through the deployment's Slack auth config, back to Settings", async () => {
    if (slackChannel.connect.kind !== "link") throw new Error("not a link");
    await expect(
      slackChannel.connect.createLink({
        db: testDatabase.db,
        ownerId: "owner-1",
        now: new Date(),
      }),
    ).resolves.toBe("https://connect.composio.dev/link/lk_example");
    expect(composio.link).toHaveBeenCalledWith("owner-1", "ac_example", {
      callbackUrl: "https://bot.example.com/settings?slack=done",
      allowMultiple: true,
    });
  });

  it("finishes only connections under the deployment's auth config", async () => {
    if (slackChannel.connect.kind !== "link") throw new Error("not a link");
    await expect(
      slackChannel.connect.finishLink?.({
        db: testDatabase.db,
        ownerId: "owner-1",
        now: new Date(),
      }),
    ).rejects.toMatchObject({ _tag: "SlackNotConnectedError" });
    expect(composio.list).toHaveBeenCalledWith(
      expect.objectContaining({ authConfigIds: ["ac_example"] }),
    );
  });
});

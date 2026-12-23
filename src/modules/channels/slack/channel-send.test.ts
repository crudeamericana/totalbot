import { afterEach, describe, expect, it, vi } from "vitest";

const composio = vi.hoisted(() => {
  vi.stubEnv("COMPOSIO_SLACK_AUTH_CONFIG_ID", "ac_example");
  vi.stubEnv("BETTER_AUTH_URL", "https://bot.example.com");
  return {
    execute: vi.fn(async (_slug: string, _body: object) => ({
      data: {},
      error: null,
      successful: true,
    })),
  };
});
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ tools: { execute: composio.execute } }),
}));

const { slackChannel } = await import("~/modules/channels/slack/channel");

afterEach(() => vi.clearAllMocks());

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

describe("slackChannel.send", () => {
  const link = (slackUserId: string | null) => ({
    id: "link-1",
    ownerId: "owner-1",
    channel: "slack" as const,
    externalId: "T0EXAMPLE:U0PERSON",
    details: { ...slackDetails, slackUserId },
    linkedAt: new Date(),
  });

  it("messages the person's user id, outside any thread", async () => {
    await slackChannel.send({
      link: link("U0PERSON"),
      text: "Chef: Tonight, salmon.",
      botName: "Chef",
    });
    expect(composio.execute).toHaveBeenCalledWith("SLACKBOT_SEND_MESSAGE", {
      userId: "owner-1",
      connectedAccountId: "ca_example",
      arguments: {
        channel: "U0PERSON",
        markdown_text: "Chef: Tonight, salmon.",
      },
      dangerouslySkipVersionCheck: true,
    });
  });

  it("splits a long message like a reply", async () => {
    const part = "a".repeat(2000);
    await slackChannel.send({
      link: link("U0PERSON"),
      text: `${part}\n\n${part}`,
      botName: "Nova",
    });
    expect(composio.execute).toHaveBeenCalledTimes(2);
  });

  it("has no one to message while the link waits for its code", async () => {
    await expect(
      slackChannel.send({ link: link(null), text: "Hi", botName: "Nova" }),
    ).rejects.toMatchObject({
      _tag: "ChannelSendFailedError",
      userMessage: "Couldn't send to Slack. Reconnect it in Settings.",
    });
    expect(composio.execute).not.toHaveBeenCalled();
  });
});

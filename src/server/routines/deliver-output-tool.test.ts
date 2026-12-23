import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catchToolErrors } from "~/server/agent/_utils/catch-tool-errors";
import {
  ChannelAddressMissingError,
  ChannelSendFailedError,
} from "~/server/channels/errors";
import { createAgentTest } from "~/server/testing/agent-test";
import {
  fakeChannelModules,
  fakeChannelSends,
  keepFakeChannels,
} from "~/server/testing/fake-channel-modules";

vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules: channelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules };
});

const { deliverOutputTool } =
  await import("~/server/routines/deliver-output-tool");

const agentTest = await createAgentTest();
const { db, botId, ownerId } = agentTest;
const options = { toolCallId: "t", messages: [], context: {} };

type Runnable = {
  execute?(input: object, runOptions: typeof options): PromiseLike<object>;
};

const deliver = async (input: {
  isMain: boolean;
  channels: ("slack" | "imessage" | "telegram")[];
}) => {
  const failures: string[] = [];
  const tools = catchToolErrors({
    deliver_output: deliverOutputTool({
      db,
      bot: { id: botId, ownerId, name: "Chef", isMain: input.isMain },
      source: { outputChannels: input.channels },
      onDeliveryFailure: (message) => failures.push(message),
    }),
  });
  const runnable: Runnable | undefined = tools.deliver_output;
  const result = await runnable?.execute?.({ text: "Miso salmon" }, options);
  return { result, failures };
};

const telegramModule = () => {
  const module = fakeChannelModules.find(
    (candidate) => candidate.id === "telegram",
  );
  if (module === undefined) throw new Error("telegram module missing");
  return module;
};

const link = (channel: "slack" | "imessage" | "telegram") =>
  db.channelLink.create({
    data: { ownerId, channel, externalId: `${channel}-1` },
  });

beforeEach(async () => {
  await agentTest.seed();
  fakeChannelSends.length = 0;
  keepFakeChannels(["slack", "imessage", "telegram"]);
});

afterAll(async () => {
  await agentTest.close();
});

describe("deliver_output", () => {
  it("sends a main bot's text unprefixed to each channel", async () => {
    await link("telegram");
    await link("slack");
    const { result, failures } = await deliver({
      isMain: true,
      channels: ["telegram", "slack"],
    });
    expect(result).toEqual({ ok: true, sentTo: ["telegram", "slack"] });
    expect(failures).toEqual([]);
    expect(fakeChannelSends.map((send) => send.text)).toEqual([
      "Miso salmon",
      "Miso salmon",
    ]);
  });

  it("starts a non-main bot's text with its name", async () => {
    await link("telegram");
    await deliver({ isMain: false, channels: ["telegram"] });
    expect(fakeChannelSends[0]).toMatchObject({
      text: "Chef: Miso salmon",
      botName: "Chef",
    });
  });

  it("succeeds with nothing sent when there are no channels", async () => {
    const { result, failures } = await deliver({ isMain: true, channels: [] });
    expect(result).toEqual({ ok: true, sentTo: [] });
    expect(failures).toEqual([]);
  });

  it("skips an unlinked channel, delivers to the rest and records the sentence", async () => {
    await link("telegram");
    const { result, failures } = await deliver({
      isMain: true,
      channels: ["slack", "telegram"],
    });
    expect(result).toEqual({ ok: true, sentTo: ["telegram"] });
    expect(failures).toEqual([
      "Couldn't send to Slack. Reconnect it in Settings.",
    ]);
  });

  it("returns ok false when every channel fails", async () => {
    const { result, failures } = await deliver({
      isMain: true,
      channels: ["slack", "telegram"],
    });
    expect(result).toEqual({
      ok: false,
      message:
        "Couldn't send to Slack. Reconnect it in Settings. Couldn't send to Telegram. Reconnect it in Settings.",
    });
    expect(failures).toHaveLength(2);
  });

  it("records a missing address with its own sentence", async () => {
    await link("telegram");
    const send = vi.spyOn(telegramModule(), "send").mockRejectedValueOnce(
      new ChannelAddressMissingError({
        channel: "telegram",
        botName: "Chef",
      }),
    );
    const { failures } = await deliver({
      isMain: true,
      channels: ["telegram"],
    });
    expect(failures).toEqual([
      "Message Chef on Telegram once, then this routine can reach you there.",
    ]);
    send.mockRestore();
  });

  it("hides any other send error behind the reconnect sentence", async () => {
    await link("telegram");
    const send = vi
      .spyOn(telegramModule(), "send")
      .mockRejectedValueOnce(new Error("photon 500 secret-detail"));
    const { result, failures } = await deliver({
      isMain: true,
      channels: ["telegram"],
    });
    expect(failures).toEqual([
      new ChannelSendFailedError("telegram").userMessage,
    ]);
    expect(JSON.stringify(result)).not.toContain("secret-detail");
    send.mockRestore();
  });

  it("records the sentence for a channel whose module is not installed", async () => {
    await link("telegram");
    keepFakeChannels(["slack"]);
    const { failures } = await deliver({
      isMain: true,
      channels: ["telegram"],
    });
    expect(failures).toEqual([
      "Couldn't send to Telegram. Reconnect it in Settings.",
    ]);
  });
});

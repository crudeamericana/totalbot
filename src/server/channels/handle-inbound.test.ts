import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { tool } from "ai";
import { z } from "zod";
import type { ChannelModule } from "~/modules/channels/types";
import { log } from "~/server/clients/log";
import { BotBusyError, RateLimitedError } from "~/server/errors";
import { createChannelTest } from "~/server/testing/channel-test";

// Fake modules, so the test holds whichever channels a pruned app keeps.
vi.mock("~/modules/channels", () => ({
  channelModules: [] satisfies ChannelModule[],
}));

const { handleInbound } = await import("~/server/channels/handle-inbound");

const channelTest = await createChannelTest();
const { db, botId, threadId, now, inbound, depsFor } = channelTest;

beforeEach(channelTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await channelTest.close();
});

const userMessageChannel = async () =>
  (await db.message.findFirst({ where: { threadId, role: "user" } }))?.channel;

describe("handleInbound turns", () => {
  it("answers on the main bot", async () => {
    const { message, sends, typing } = inbound("what's up?");
    await handleInbound(message, depsFor([{ text: "Not much." }]).deps);
    expect(sends).toEqual(["Not much."]);
    expect(typing.count).toBe(1);
    const saved = await db.message.findMany({
      where: { threadId },
      orderBy: { createdAt: "asc" },
      select: { role: true, channel: true, botId: true },
    });
    expect(saved).toEqual([
      { role: "user", channel: "telegram", botId: null },
      { role: "assistant", channel: "telegram", botId },
    ]);
  });

  it("saves the user message with its channel", async () => {
    const { message } = inbound("remember this");
    await handleInbound(message, depsFor([{ text: "Noted." }]).deps);
    expect(await userMessageChannel()).toBe("telegram");
  });

  it("sends the busy sentence when the bot is busy", async () => {
    const { message, sends } = inbound("again?");
    const { deps } = depsFor([], {
      acquireBotLock: async () => {
        throw new BotBusyError("Nova");
      },
    });
    await handleInbound(message, deps);
    expect(sends).toEqual(["Nova is still working on your last message."]);
    // The message is kept even though the bot could not take it.
    expect(await userMessageChannel()).toBe("telegram");
  });

  it("sends the rate-limit sentence", async () => {
    const { message, sends } = inbound("more");
    const { deps } = depsFor([], {
      enforceRateLimit: async () => {
        throw new RateLimitedError(new Date(now.getTime() + 10 * 60_000), {
          now,
        });
      },
    });
    await handleInbound(message, deps);
    expect(sends).toEqual([
      "You've hit the limit for now. Try again in about 10 minutes.",
    ]);
  });

  it("sends the failure sentence when the model fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { message, sends } = inbound("go");
    const { deps } = depsFor([
      { text: "Starting", error: new Error("provider exploded") },
    ]);
    await handleInbound(message, deps);
    expect(sends).toEqual([
      "Starting\n\nSomething on our side failed. Try again in a minute.",
    ]);
  });

  it("stops a turn that runs past its deadline and still replies", async () => {
    const { message, sends } = inbound("research everything");
    const { deps } = depsFor([
      { text: "Halfway there", hold: new Promise<void>(() => undefined) },
    ]);
    await handleInbound(message, { ...deps, turnDeadlineMilliseconds: 50 });
    expect(sends).toEqual([
      "Halfway there\n\nThis reply was stopped before it finished.",
    ]);
    const run = await db.run.findFirst({ select: { status: true } });
    expect(run?.status).toBe("failed");
  });

  it("logs a failed send without throwing", async () => {
    const errors = vi.spyOn(log, "error").mockImplementation(() => undefined);
    const failure = Object.assign(new Error("chat text leaked here"), {
      _tag: "SlackReplyError",
    });
    const { message } = inbound("hi", { failSend: failure });
    await expect(
      handleInbound(message, depsFor([{ text: "Hello." }]).deps),
    ).resolves.toBeUndefined();
    expect(errors).toHaveBeenCalledWith("A channel reply could not be sent", {
      channel: "telegram",
      errorTag: "SlackReplyError",
    });
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/leaked|Hello/);
  });

  it("says Done. after a turn that only used tools", async () => {
    const { message, sends } = inbound("tidy up");
    const { deps } = depsFor(
      [{ toolCall: { toolName: "noop", input: "{}" } }, { text: "" }],
      {
        composioTools: async () => ({
          noop: tool({
            description: "Does nothing",
            inputSchema: z.object({}),
            execute: async () => "ok",
          }),
        }),
      },
    );
    await handleInbound(message, deps);
    expect(sends).toEqual(["Done."]);
  });

  it("sends a long reply in order", async () => {
    const long = Array.from(
      { length: 600 },
      (_, index) => `line ${index}`,
    ).join("\n");
    const { message, sends } = inbound("tell me everything");
    await handleInbound(message, depsFor([{ text: long }]).deps);
    expect(sends).toEqual([long]);
  });
});

describe("handleInbound address", () => {
  const address = { spaceId: "pho_spc_1", senderId: "pho_usr_agent" };
  const savedDetails = async () =>
    (await db.channelLink.findFirstOrThrow({ where: { externalId: "1001" } }))
      .details;

  it("saves the address of a linked owner's message", async () => {
    const { message } = inbound("hi", { address });
    await handleInbound(message, depsFor([{ text: "Hello." }]).deps);
    expect(await savedDetails()).toEqual({
      channel: "telegram",
      displayName: null,
      address,
    });
  });

  it("writes again only when the address changed", async () => {
    const update = vi.spyOn(db.channelLink, "update");
    for (const next of [
      address,
      address,
      { ...address, spaceId: "pho_spc_2" },
    ]) {
      const { message } = inbound("hi", { address: next });
      await handleInbound(message, depsFor([{ text: "Hello." }]).deps);
    }
    expect(update).toHaveBeenCalledTimes(2);
    expect(await savedDetails()).toMatchObject({
      address: { spaceId: "pho_spc_2" },
    });
  });

  it("saves nothing for a sender who is not linked", async () => {
    const { message } = inbound("hi", { externalId: "2002", address });
    await handleInbound(message, depsFor().deps);
    expect(await db.channelLink.count()).toBe(1);
    expect(await savedDetails()).toBeNull();
  });

  it("still replies when saving the address fails", async () => {
    vi.spyOn(db.channelLink, "update").mockRejectedValueOnce(
      new Error("db down"),
    );
    const warn = vi.spyOn(log, "warn");
    const { message, sends } = inbound("hi", { address });
    await handleInbound(message, depsFor([{ text: "Hello." }]).deps);
    expect(sends).toEqual(["Hello."]);
    expect(warn).toHaveBeenCalledWith("Saving channel address failed", {
      channel: "telegram",
      errorTag: "Error",
    });
  });
});

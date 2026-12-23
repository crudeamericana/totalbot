import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { ChannelModule } from "~/modules/channels/types";
import { createChannelTest } from "~/server/testing/channel-test";

// Fake modules, so the test holds whichever channels a pruned app keeps.
vi.mock("~/modules/channels", () => ({
  channelModules: [
    {
      id: "telegram",
      source: "photon",
      connectHint: "connect Telegram in Settings",
      send: async () => undefined,
      connect: { kind: "link", createLink: async () => "https://example.com" },
      parse: async () => null,
    },
  ] satisfies ChannelModule[],
}));

const { handleInbound } = await import("~/server/channels/handle-inbound");

const channelTest = await createChannelTest();
const { db, ownerId, botId, now, inbound, depsFor } = channelTest;

beforeEach(channelTest.seed);

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await channelTest.close();
});

const telegramLink = (externalId: string) =>
  db.channelLink.findUnique({
    where: { channel_externalId: { channel: "telegram", externalId } },
  });

const addCode = (code: string, owner: string, expiresInMilliseconds: number) =>
  db.linkCode.create({
    data: {
      code,
      ownerId: owner,
      channel: "telegram",
      expiresAt: new Date(now.getTime() + expiresInMilliseconds),
    },
  });

describe("handleInbound routing and linking", () => {
  it("routes @name to that bot and strips it", async () => {
    const { message, sends } = inbound("@CHEF what's for dinner?");
    await handleInbound(message, depsFor([{ text: "Pasta." }]).deps);
    expect(sends).toEqual(["Pasta."]);
    const saved = await db.message.findMany({
      where: { thread: { botId: "bot-chef" }, role: "user" },
    });
    expect(saved.map((row) => row.parts)).toEqual([
      [{ type: "text", text: "what's for dinner?" }],
    ]);
    expect(await db.message.count({ where: { thread: { botId } } })).toBe(0);
  });

  it("uses the owner the service names, without a link", async () => {
    const { message, sends } = inbound("hi", { externalId: "x", ownerId });
    await handleInbound(message, depsFor([{ text: "Hello." }]).deps);
    expect(sends).toEqual(["Hello."]);
  });

  it("links with a valid start code", async () => {
    await addCode("abc_123-XY", ownerId, 60_000);
    const { message, sends } = inbound("/start abc_123-XY", {
      externalId: "2002",
    });
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual(["Connected. Message me any time."]);
    expect(await telegramLink("2002")).toMatchObject({
      ownerId,
      details: { channel: "telegram", displayName: null },
    });
    expect(await db.linkCode.count()).toBe(0);
  });

  it("links with the bare code, for when Telegram drops the start payload", async () => {
    await addCode("abcdefgh_123-XYZ", ownerId, 60_000);
    const { message, sends } = inbound(" abcdefgh_123-XYZ ", {
      externalId: "2002",
    });
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual(["Connected. Message me any time."]);
    expect((await telegramLink("2002"))?.ownerId).toBe(ownerId);
  });

  it("sends a linked person's code-shaped message to the bot", async () => {
    await addCode("abcdefgh_123-XYZ", ownerId, 60_000);
    const { message, sends } = inbound("abcdefgh_123-XYZ");
    await handleInbound(message, depsFor([{ text: "A code?" }]).deps);
    expect(sends).toEqual(["A code?"]);
    expect(await db.linkCode.count()).toBe(1);
  });

  it("rejects an expired start code", async () => {
    await addCode("old", ownerId, -1);
    const { message, sends } = inbound("/start old", { externalId: "2002" });
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([
      "That link has expired. Open Settings and tap Open in Telegram again.",
    ]);
    expect(await telegramLink("2002")).toBeNull();
  });

  it("refuses a Telegram account linked elsewhere", async () => {
    await db.user.create({
      data: { id: "owner-2", name: "Sam", email: "sam@example.com" },
    });
    await addCode("sams-code", "owner-2", 60_000);
    const { message, sends } = inbound("/start sams-code");
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual([
      "This Telegram account is already connected to another account.",
    ]);
    expect((await telegramLink("1001"))?.ownerId).toBe(ownerId);
  });

  it("tells a stranger how to connect at most once a minute", async () => {
    const { deps, redis, model } = depsFor();
    const first = inbound("hello?", { externalId: "stranger" });
    await handleInbound(first.message, deps);
    const second = inbound("hello??", { externalId: "stranger" });
    await handleInbound(second.message, deps);
    expect(first.sends).toEqual([
      "To talk to this bot, sign in at https://bot.example.com and connect Telegram in Settings.",
    ]);
    expect(second.sends).toEqual([]);
    redis.clock.now += 60_000;
    const nextDay = inbound("hello?", { externalId: "stranger" });
    await handleInbound(nextDay.message, deps);
    expect(nextDay.sends).toHaveLength(1);
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it("asks an owner with no bot to create one", async () => {
    await db.bot.deleteMany({ where: { ownerId } });
    const { message, sends } = inbound("hi");
    await handleInbound(message, depsFor().deps);
    expect(sends).toEqual(["Create a bot first at https://bot.example.com."]);
  });
});

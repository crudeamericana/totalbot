import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resolveTargetBot } from "~/server/channels/resolve-target-bot";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, ownerId, botId } = agentTest;

beforeEach(async () => {
  await agentTest.seed();
  await db.bot.update({ where: { id: botId }, data: { isMain: true } });
  await db.bot.create({
    data: {
      id: "bot-chef",
      ownerId,
      name: "Sous Chef",
      nameKey: "sous chef",
      palette: "brown",
      shape: "ghost",
    },
  });
});

afterAll(async () => {
  await agentTest.close();
});

describe("resolveTargetBot", () => {
  it("picks the main bot and keeps the text", async () => {
    expect(await resolveTargetBot(db, { ownerId, text: "hi there" })).toEqual({
      botId,
      text: "hi there",
    });
  });

  it("routes @name, matching a name with a space, and strips it", async () => {
    expect(
      await resolveTargetBot(db, { ownerId, text: "@sous CHEF  what's up" }),
    ).toEqual({ botId: "bot-chef", text: "what's up" });
  });

  it("falls back to the main bot for an unknown @name, text untouched", async () => {
    expect(
      await resolveTargetBot(db, { ownerId, text: "@nobody hello" }),
    ).toEqual({ botId, text: "@nobody hello" });
  });

  it("does not take a longer word for a bot's name", async () => {
    await db.bot.update({
      where: { id: "bot-chef" },
      data: { name: "Sous", nameKey: "sous" },
    });
    expect(
      await resolveTargetBot(db, { ownerId, text: "@soussy hello" }),
    ).toEqual({ botId, text: "@soussy hello" });
  });

  it("sends a bare @name to that bot as written", async () => {
    expect(await resolveTargetBot(db, { ownerId, text: "@Sous Chef" })).toEqual(
      { botId: "bot-chef", text: "@Sous Chef" },
    );
  });

  it("strips the right length when lowercasing changes it", async () => {
    await db.bot.update({
      where: { id: "bot-chef" },
      data: { name: "İz", nameKey: "İz".toLowerCase() },
    });
    expect(await resolveTargetBot(db, { ownerId, text: "@İz,hello" })).toEqual({
      botId,
      text: "@İz,hello",
    });
    expect(await resolveTargetBot(db, { ownerId, text: "@İZ hello" })).toEqual({
      botId: "bot-chef",
      text: "hello",
    });
  });

  it("returns null when the owner has no bots", async () => {
    await db.bot.deleteMany({ where: { ownerId } });
    expect(await resolveTargetBot(db, { ownerId, text: "hi" })).toBeNull();
  });
});

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { findMainBot } from "~/server/bots/_utils/find-main-bot";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("findMainBot", () => {
  it("finds nothing, and creates nothing, for a person with no bots", async () => {
    expect(await findMainBot(db, "owner-1")).toBeNull();
    expect(await db.bot.count()).toBe(0);
  });

  it("returns the main bot among a person's bots", async () => {
    const look = { palette: "teal", shape: "ghost" } as const;
    await db.bot.create({
      data: {
        id: "bot-other",
        ownerId: "owner-1",
        name: "Mo",
        nameKey: "mo",
        ...look,
      },
    });
    await db.bot.create({
      data: {
        id: "bot-main",
        ownerId: "owner-1",
        name: "Pip",
        nameKey: "pip",
        ...look,
        isMain: true,
      },
    });
    expect(await findMainBot(db, "owner-1")).toEqual({ id: "bot-main" });
  });
});

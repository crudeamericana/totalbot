import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { isMainBotViolation } from "~/server/bots/_utils/is-main-bot-violation";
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

const insertBot = (name: string, nameKey: string, isMain: boolean) =>
  db.bot.create({
    data: {
      ownerId: "owner-1",
      name,
      nameKey,
      palette: "brown",
      shape: "ghost",
      isMain,
    },
  });

const failureOf = async (insert: Promise<unknown>) => {
  const error = await insert.then(
    () => null,
    (caught: Error) => caught,
  );
  if (!error) throw new Error("expected the insert to fail");
  return error;
};

describe("isMainBotViolation", () => {
  it("recognizes a second main bot for the same owner", async () => {
    await insertBot("Nova", "nova", true);
    expect(
      isMainBotViolation(await failureOf(insertBot("Chef", "chef", true))),
    ).toBe(true);
  });

  it("does not match a duplicate name", async () => {
    await insertBot("Chef", "chef", true);
    expect(
      isMainBotViolation(await failureOf(insertBot("chef", "chef", false))),
    ).toBe(false);
  });

  it("ignores errors that are not Prisma unique violations", () => {
    expect(isMainBotViolation(new Error("ownerId"))).toBe(false);
  });
});

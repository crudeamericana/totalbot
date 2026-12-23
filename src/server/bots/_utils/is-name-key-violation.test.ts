import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { isNameKeyViolation } from "~/server/bots/_utils/is-name-key-violation";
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

describe("isNameKeyViolation", () => {
  it("recognizes a duplicate (ownerId, nameKey)", async () => {
    await insertBot("Chef", "chef", true);
    expect(
      isNameKeyViolation(await failureOf(insertBot("chef", "chef", false))),
    ).toBe(true);
  });

  it("does not map a violation of the main-bot index", async () => {
    await insertBot("Nova", "nova", true);
    expect(
      isNameKeyViolation(await failureOf(insertBot("Chef", "chef", true))),
    ).toBe(false);
  });

  it("ignores errors that are not Prisma unique violations", () => {
    expect(isNameKeyViolation(new Error("nameKey"))).toBe(false);
  });
});

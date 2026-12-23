import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();

beforeEach(async () => {
  await testDatabase.reset();
});

afterAll(async () => {
  await testDatabase.close();
});

describe("createTestCaller", () => {
  it("calls a real procedure as the signed-in user", async () => {
    await testDatabase.db.user.create({
      data: { id: "user-1", name: "One", email: "one@example.com" },
    });
    const caller = createTestCaller({
      db: testDatabase.db,
      userId: "user-1",
    });
    const created = await caller.bots.create({
      name: "Pip",
      palette: "teal",
      shape: "ghost",
    });
    await expect(caller.bots.list()).resolves.toEqual([
      { ...created, working: false, unread: false },
    ]);
  });

  it("signs an anonymous caller out of protected procedures", async () => {
    const caller = createTestCaller({ db: testDatabase.db });
    await expect(caller.bots.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

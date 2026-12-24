import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;
const seed = (id: string) =>
  db.user.create({ data: { id, name: id, email: `${id}@example.com` } });

beforeEach(async () => {
  await testDatabase.reset();
  await seed("owner-a");
});
afterAll(async () => testDatabase.close());

describe("one-click assistant start", () => {
  it("creates exactly one persistent ZipBot with a greeting and returns it on repeat", async () => {
    const caller = createTestCaller({ db, userId: "owner-a" });
    const first = await caller.bots.start();
    const again = await caller.bots.start();
    expect(first).toMatchObject({
      name: "ZipBot",
      isMain: true,
      shape: "rocket",
    });
    expect(again.id).toBe(first.id);
    expect(await db.bot.count({ where: { ownerId: "owner-a" } })).toBe(1);
    expect(await db.message.count({ where: { botId: first.id } })).toBe(1);
  });

  it("preserves an existing owner-selected main assistant and specialist", async () => {
    const caller = createTestCaller({ db, userId: "owner-a" });
    const main = await caller.bots.create({
      name: "My assistant",
      shape: "cloud",
      palette: "blue",
    });
    const specialist = await caller.bots.create({
      name: "Specialist",
      shape: "star",
      palette: "teal",
    });
    expect((await caller.bots.start()).id).toBe(main.id);
    expect(await db.bot.count({ where: { ownerId: "owner-a" } })).toBe(2);
    expect(
      await db.bot.findUnique({ where: { id: specialist.id } }),
    ).toMatchObject({ isMain: false, name: "Specialist" });
  });

  it("keeps owners separate and refuses anonymous starts", async () => {
    await seed("owner-b");
    const a = await createTestCaller({ db, userId: "owner-a" }).bots.start();
    const b = await createTestCaller({ db, userId: "owner-b" }).bots.start();
    expect(a.id).not.toBe(b.id);
    await expect(createTestCaller({ db }).bots.start()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("concurrent starts return the same assistant without creating a specialist", async () => {
    const caller = createTestCaller({ db, userId: "owner-a" });
    const bots = await Promise.all([
      caller.bots.start(),
      caller.bots.start(),
      caller.bots.start(),
    ]);
    expect(new Set(bots.map((bot) => bot.id)).size).toBe(1);
    expect(await db.bot.count({ where: { ownerId: "owner-a" } })).toBe(1);
  });
});

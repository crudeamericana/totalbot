import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

const seedUser = (id: string) =>
  db.user.create({ data: { id, name: id, email: `${id}@example.com` } });

beforeEach(async () => {
  await testDatabase.reset();
  await seedUser("owner-1");
});

afterAll(async () => {
  await testDatabase.close();
});

const pip = { name: "Pip", palette: "teal", shape: "bull" } as const;
const mo = { name: "Mo", palette: "brown", shape: "ghost" } as const;

describe("bots.create", () => {
  it("creates the first bot as the main bot, then non-main bots, each with the chosen name and look", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const first = await caller.bots.create(pip);
    const second = await caller.bots.create(mo);
    expect(first).toMatchObject({ ...pip, isMain: true });
    expect(second).toMatchObject({ ...mo, isMain: false });
    const rows = await db.bot.findMany({
      select: { nameKey: true },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((row) => row.nameKey)).toEqual(["pip", "mo"]);
  });

  it("opens the new bot's chat with its own first message", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const bot = await caller.bots.create(pip);
    const thread = await db.thread.findUniqueOrThrow({
      where: { botId: bot.id },
      select: {
        messages: { select: { role: true, botId: true, parts: true } },
      },
    });
    expect(thread.messages).toEqual([
      {
        role: "assistant",
        botId: bot.id,
        parts: [
          {
            type: "text",
            text: "Hi owner-1, I'm Pip. What would you like me to help you with? It can be a one-off task or something you'd like me to handle regularly.",
          },
        ],
      },
    ]);
  });

  it("refuses a name the person already uses, whatever its case", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    await caller.bots.create(pip);
    await expect(
      caller.bots.create({ ...mo, name: "PIP" }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "You already have a bot called PIP.",
    });
    expect(await db.bot.count()).toBe(1);
  });

  it("refuses an empty name and a look that does not exist", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    await expect(
      caller.bots.create({ ...pip, name: "  " }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      // @ts-expect-error a palette outside the enum
      caller.bots.create({ ...pip, palette: "neon" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await db.bot.count()).toBe(0);
  });

  it("the loser of two concurrent first creates becomes a non-main bot", async () => {
    // PGlite runs one transaction at a time, so a trigger stands in for the other create:
    // it inserts a main bot between this create's count and its insert.
    await db.$executeRawUnsafe(`
      CREATE FUNCTION concurrent_first_bot() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.id <> 'concurrent-bot' AND NOT EXISTS (SELECT 1 FROM "Bot" WHERE id = 'concurrent-bot') THEN
          INSERT INTO "Bot" (id, "ownerId", name, "nameKey", palette, shape, "isMain")
          VALUES ('concurrent-bot', NEW."ownerId", 'Mo', 'mo', 'brown', 'ghost', true);
        END IF;
        RETURN NEW;
      END $$`);
    await db.$executeRawUnsafe(
      `CREATE TRIGGER concurrent_first_bot BEFORE INSERT ON "Bot" FOR EACH ROW EXECUTE FUNCTION concurrent_first_bot()`,
    );
    try {
      const caller = createTestCaller({ db, userId: "owner-1" });
      const created = await caller.bots.create(pip);
      expect(created.isMain).toBe(false);
      expect(
        await db.bot.findMany({
          select: { id: true, isMain: true },
          where: { isMain: true },
        }),
      ).toEqual([{ id: "concurrent-bot", isMain: true }]);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER concurrent_first_bot ON "Bot"`);
      await db.$executeRawUnsafe(`DROP FUNCTION concurrent_first_bot()`);
    }
  });

  it("gives each owner their own main bot", async () => {
    await seedUser("owner-2");
    const first = await createTestCaller({
      db,
      userId: "owner-1",
    }).bots.create(pip);
    const second = await createTestCaller({
      db,
      userId: "owner-2",
    }).bots.create(pip);
    expect([first.isMain, second.isMain]).toEqual([true, true]);
  });

  it("rejects an anonymous caller", async () => {
    const caller = createTestCaller({ db });
    await expect(caller.bots.create(pip)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

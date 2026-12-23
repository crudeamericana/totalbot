import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "~/server/testing/test-db";

const testDb = await createTestDb();
const { db } = testDb;

const createUser = (id: string) =>
  db.user.create({ data: { id, name: id, email: `${id}@example.com` } });

const createBot = (ownerId: string, name: string, isMain: boolean) =>
  db.bot.create({
    data: {
      ownerId,
      name,
      nameKey: name.toLowerCase(),
      shape: "ghost",
      palette: "teal",
      isMain,
    },
  });

describe("createTestDb", () => {
  beforeEach(async () => {
    await testDb.reset();
    await createUser("o1");
    await createUser("o2");
  });
  afterAll(async () => {
    await testDb.close();
  });

  it("applies migrations", async () => {
    expect(await db.bot.count()).toBe(0);
    const extensions = await db.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'`;
    expect(extensions).toEqual([{ extname: "vector" }]);
  });

  it("allows only one main bot per owner", async () => {
    await createBot("o1", "Nova", true);
    await expect(createBot("o1", "Chef", true)).rejects.toMatchObject({
      code: "P2002",
    });
    await expect(createBot("o2", "Nova", true)).resolves.toMatchObject({
      ownerId: "o2",
      isMain: true,
    });
  });

  it("nameKey is unique per owner", async () => {
    await createBot("o1", "Chef", false);
    await expect(createBot("o1", "chef", false)).rejects.toMatchObject({
      code: "P2002",
    });
    await expect(createBot("o2", "chef", false)).resolves.toMatchObject({
      nameKey: "chef",
      palette: "teal",
      shape: "ghost",
    });
  });

  it("reset empties the tables", async () => {
    await createBot("o1", "Nova", true);
    await testDb.reset();
    expect(await db.bot.count()).toBe(0);
    expect(await db.user.count()).toBe(0);
  });

  it("deleting a bot cascades its threads, routines and runs", async () => {
    const bot = await createBot("o1", "Nova", true);
    await db.thread.create({ data: { botId: bot.id } });
    await db.routine.create({
      data: {
        botId: bot.id,
        name: "Morning brief",
        cron: "0 8 * * *",
        timezone: "Europe/London",
        prompt: "Summarise my inbox",
      },
    });
    await db.run.create({
      data: { botId: bot.id, source: "chat", status: "succeeded" },
    });

    await db.bot.delete({ where: { id: bot.id } });

    expect(await db.thread.count()).toBe(0);
    expect(await db.routine.count()).toBe(0);
    expect(await db.run.count()).toBe(0);
  });

  it("deleting a bot keeps other bots' messages and nulls Message.botId", async () => {
    const nova = await createBot("o1", "Nova", true);
    const chef = await createBot("o1", "Chef", false);
    const thread = await db.thread.create({ data: { botId: nova.id } });
    await db.message.create({
      data: {
        id: "m1",
        threadId: thread.id,
        botId: chef.id,
        role: "assistant",
        parts: [],
      },
    });

    await db.bot.delete({ where: { id: chef.id } });

    expect(await db.message.findUnique({ where: { id: "m1" } })).toMatchObject({
      threadId: thread.id,
      botId: null,
    });
  });

  it("deleting a user cascades their bots", async () => {
    await createBot("o1", "Nova", true);
    await createBot("o2", "Nova", true);

    await db.user.delete({ where: { id: "o1" } });

    expect(await db.bot.findMany({ select: { ownerId: true } })).toEqual([
      { ownerId: "o2" },
    ]);
  });
});

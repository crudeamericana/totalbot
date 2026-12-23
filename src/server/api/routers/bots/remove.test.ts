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
  await seedUser("owner-2");
});

afterAll(async () => {
  await testDatabase.close();
});

const pip = { name: "Pip", palette: "teal", shape: "bull" } as const;
const mo = { name: "Mo", palette: "brown", shape: "ghost" } as const;

describe("bots.remove", () => {
  it("deletes a bot with its chat and memory, and makes the oldest other bot main", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const first = await caller.bots.create(pip);
    const second = await caller.bots.create(mo);
    await db.bettermemoryFile.create({
      data: { path: `users/${first.id}/notes.md`, text: "x", etag: "1" },
    });
    await db.bettermemoryMessage.create({
      data: {
        owner: `transcripts/users/${first.id}/`,
        sessionId: "s",
        id: "m",
        role: "user",
        text: "hi",
      },
    });
    await db.bettermemoryFile.create({
      data: { path: `users/${second.id}/notes.md`, text: "y", etag: "1" },
    });

    expect(await caller.bots.remove({ botId: first.id })).toEqual({
      id: first.id,
      nextBotId: second.id,
    });
    const left = await db.bot.findMany({ select: { id: true, isMain: true } });
    expect(left).toEqual([{ id: second.id, isMain: true }]);
    expect(await db.thread.count({ where: { botId: first.id } })).toBe(0);
    expect(await db.bettermemoryMessage.count()).toBe(0);
    expect(
      (await db.bettermemoryFile.findMany({ select: { path: true } })).map(
        (file) => file.path,
      ),
    ).toEqual([`users/${second.id}/notes.md`]);
  });

  it("goes nowhere once the last bot is gone", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const only = await caller.bots.create(pip);
    expect(await caller.bots.remove({ botId: only.id })).toEqual({
      id: only.id,
      nextBotId: null,
    });
  });

  it("never deletes someone else's bot", async () => {
    const theirs = await createTestCaller({
      db,
      userId: "owner-2",
    }).bots.create(pip);
    await expect(
      createTestCaller({ db, userId: "owner-1" }).bots.remove({
        botId: theirs.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await db.bot.count()).toBe(1);
  });

  it("waits while the bot is working", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const bot = await caller.bots.create(pip);
    await db.run.create({
      data: { botId: bot.id, source: "chat", status: "running" },
    });
    await expect(caller.bots.remove({ botId: bot.id })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(await db.bot.count()).toBe(1);
  });
});

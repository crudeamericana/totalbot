import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  for (const id of ["owner-1", "owner-2"])
    await db.user.create({
      data: { id, name: id, email: `${id}@example.com` },
    });
});

afterAll(async () => {
  await testDatabase.close();
});

const pip = { name: "Pip", palette: "teal", shape: "bull" } as const;

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

describe("bots.markRead", () => {
  it("clears a bot's unread marker once you have read its chat", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const bot = await caller.bots.create(pip);
    const thread = await db.thread.update({
      where: { botId: bot.id },
      data: { readAt: minutesAgo(10) },
    });
    await db.message.create({
      data: {
        id: "finished-task",
        threadId: thread.id,
        botId: bot.id,
        role: "assistant",
        parts: [{ type: "text", text: "Done." }],
        createdAt: minutesAgo(5),
      },
    });
    expect((await caller.bots.list())[0]?.unread).toBe(true);

    await caller.bots.markRead({ botId: bot.id });
    expect((await caller.bots.list())[0]?.unread).toBe(false);
  });

  it("never touches someone else's chat", async () => {
    const theirs = await createTestCaller({
      db,
      userId: "owner-2",
    }).bots.create(pip);
    const before = await db.thread.findUniqueOrThrow({
      where: { botId: theirs.id },
    });
    await createTestCaller({ db, userId: "owner-1" }).bots.markRead({
      botId: theirs.id,
    });
    const after = await db.thread.findUniqueOrThrow({
      where: { botId: theirs.id },
    });
    expect(after.readAt).toEqual(before.readAt);
  });
});

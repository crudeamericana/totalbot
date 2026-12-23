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

describe("bots.update", () => {
  it("changes a bot's name and look", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const bot = await caller.bots.create(pip);
    const updated = await caller.bots.update({
      botId: bot.id,
      name: "Pippa",
      palette: "blue",
      shape: "bunny",
    });
    expect(updated).toMatchObject({
      id: bot.id,
      name: "Pippa",
      palette: "blue",
      shape: "bunny",
      isMain: true,
    });
    expect(
      await db.bot.findUniqueOrThrow({
        where: { id: bot.id },
        select: { nameKey: true },
      }),
    ).toEqual({ nameKey: "pippa" });
  });

  it("keeps a bot's name when only its look is given", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const bot = await caller.bots.create(pip);
    await expect(
      caller.bots.update({
        botId: bot.id,
        palette: "red",
        shape: "rocket",
      }),
    ).resolves.toMatchObject({
      name: "Pip",
      palette: "red",
      shape: "rocket",
    });
  });

  it("refuses a name another of the person's bots has", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    const first = await caller.bots.create(pip);
    await caller.bots.create(mo);
    await expect(
      caller.bots.update({ ...pip, botId: first.id, name: "mo" }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "You already have a bot called mo.",
    });
  });

  it("does not reach someone else's bot", async () => {
    const theirs = await createTestCaller({
      db,
      userId: "owner-2",
    }).bots.create(pip);
    await expect(
      createTestCaller({ db, userId: "owner-1" }).bots.update({
        ...mo,
        botId: theirs.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(
      await db.bot.findUniqueOrThrow({
        where: { id: theirs.id },
        select: { name: true },
      }),
    ).toEqual({ name: "Pip" });
  });
});

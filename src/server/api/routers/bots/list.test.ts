import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("bots.list", () => {
  it("list returns only the caller's bots, main first", async () => {
    await db.bot.createMany({
      data: [
        {
          ownerId: "owner-1",
          name: "Older",
          nameKey: "older",
          shape: "ghost",
          palette: "brown",
          createdAt: new Date("2026-01-01T00:00:00Z"),
        },
        {
          ownerId: "owner-1",
          name: "Main",
          nameKey: "main",
          palette: "teal",
          shape: "bull",
          isMain: true,
          createdAt: new Date("2026-01-03T00:00:00Z"),
        },
        {
          ownerId: "owner-1",
          name: "Newer",
          nameKey: "newer",
          shape: "ghost",
          palette: "gray",
          createdAt: new Date("2026-01-02T00:00:00Z"),
        },
        {
          ownerId: "owner-2",
          name: "Stranger",
          nameKey: "stranger",
          shape: "ghost",
          palette: "pink",
          isMain: true,
        },
      ],
    });
    const bots = await createTestCaller({ db, userId: "owner-1" }).bots.list();
    expect(bots.map((bot) => bot.name)).toEqual(["Main", "Older", "Newer"]);
    expect(bots[0]).toEqual({
      id: expect.any(String),
      name: "Main",
      palette: "teal",
      shape: "bull",
      isMain: true,
      createdAt: new Date("2026-01-03T00:00:00Z"),
      working: false,
      unread: false,
    });
  });

  it("says which bots are still working, ignoring a run too old to be alive", async () => {
    const create = (name: string) =>
      db.bot.create({
        data: {
          ownerId: "owner-1",
          name,
          nameKey: name.toLowerCase(),
          palette: "teal",
          shape: "ghost",
        },
      });
    const busy = await create("Busy");
    const idle = await create("Idle");
    const stuck = await create("Stuck");
    await db.run.createMany({
      data: [
        { botId: busy.id, source: "chat", status: "running" },
        { botId: idle.id, source: "chat", status: "succeeded" },
        {
          botId: stuck.id,
          source: "chat",
          status: "running",
          startedAt: new Date("2026-01-01T00:00:00Z"),
        },
      ],
    });
    const bots = await createTestCaller({ db, userId: "owner-1" }).bots.list();
    expect(
      Object.fromEntries(bots.map((bot) => [bot.name, bot.working])),
    ).toEqual({ Busy: true, Idle: false, Stuck: false });
  });

  it("returns an empty list for a user with no bots", async () => {
    const bots = await createTestCaller({ db, userId: "owner-1" }).bots.list();
    expect(bots).toEqual([]);
  });

  it("rejects an anonymous caller", async () => {
    await expect(createTestCaller({ db }).bots.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});

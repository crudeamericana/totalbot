import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

const routineData = {
  cron: "0 8 * * *",
  timezone: "UTC",
  prompt: "Summarize",
};

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
  await db.bot.createMany({
    data: [
      {
        id: "bot-1",
        ownerId: "owner-1",
        name: "Mine",
        nameKey: "mine",
        palette: "teal",
        shape: "ghost",
        isMain: true,
      },
      {
        id: "bot-2",
        ownerId: "owner-2",
        name: "Theirs",
        nameKey: "theirs",
        palette: "teal",
        shape: "ghost",
        isMain: true,
      },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await testDatabase.close();
});

describe("routines.remove", () => {
  it("deletes the routine and its runs", async () => {
    await db.routine.create({
      data: { id: "r1", botId: "bot-1", name: "Morning", ...routineData },
    });
    await db.run.create({
      data: {
        botId: "bot-1",
        source: "routine",
        sourceId: "r1",
        status: "succeeded",
      },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).routines.remove({ id: "r1" }),
    ).resolves.toEqual({ id: "r1" });
    expect(await db.routine.count()).toBe(0);
    expect(await db.run.count()).toBe(0);
  });

  it("refuses while a run is in progress", async () => {
    await db.routine.create({
      data: { id: "r1", botId: "bot-1", name: "Morning", ...routineData },
    });
    await db.run.create({
      data: {
        botId: "bot-1",
        source: "routine",
        sourceId: "r1",
        status: "running",
      },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).routines.remove({ id: "r1" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await db.routine.count()).toBe(1);
  });

  it("treats another owner's routine as not found", async () => {
    await db.routine.create({
      data: { id: "r2", botId: "bot-2", name: "Theirs", ...routineData },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).routines.remove({ id: "r2" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await db.routine.count()).toBe(1);
  });
});

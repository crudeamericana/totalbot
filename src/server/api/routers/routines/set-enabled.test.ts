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

describe("routines.setEnabled", () => {
  it("schedules the next occurrence after a week off, not the missed ones", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2027-01-08T10:00:00Z"),
    });
    await db.routine.create({
      data: {
        id: "r1",
        botId: "bot-1",
        name: "Morning",
        ...routineData,
        enabled: false,
      },
    });
    const row = await createTestCaller({
      db,
      userId: "owner-1",
    }).routines.setEnabled({ id: "r1", enabled: true });
    expect(row.enabled).toBe(true);
    expect(row.channelNames).toEqual([]);
    const stored = await db.routine.findUniqueOrThrow({ where: { id: "r1" } });
    expect(stored.nextRunAt).toEqual(new Date("2027-01-09T08:00:00Z"));
  });

  it("clears the next run when switched off", async () => {
    await db.routine.create({
      data: {
        id: "r1",
        botId: "bot-1",
        name: "Morning",
        ...routineData,
        nextRunAt: new Date("2027-01-09T08:00:00Z"),
      },
    });
    const row = await createTestCaller({
      db,
      userId: "owner-1",
    }).routines.setEnabled({ id: "r1", enabled: false });
    expect(row.enabled).toBe(false);
    const stored = await db.routine.findUniqueOrThrow({ where: { id: "r1" } });
    expect(stored.nextRunAt).toBeNull();
  });

  it("reports a schedule that no longer validates and leaves the routine off", async () => {
    await db.routine.create({
      data: {
        id: "r1",
        botId: "bot-1",
        name: "Broken",
        ...routineData,
        cron: "not a cron",
        enabled: false,
      },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).routines.setEnabled({
        id: "r1",
        enabled: true,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const stored = await db.routine.findUniqueOrThrow({ where: { id: "r1" } });
    expect(stored.enabled).toBe(false);
  });

  it("leaves a due run alone when the routine is already enabled", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2027-01-08T10:00:00Z"),
    });
    const due = new Date("2027-01-08T08:00:00Z");
    await db.routine.create({
      data: {
        id: "r1",
        botId: "bot-1",
        name: "Morning",
        ...routineData,
        nextRunAt: due,
      },
    });
    await createTestCaller({ db, userId: "owner-1" }).routines.setEnabled({
      id: "r1",
      enabled: true,
    });
    const stored = await db.routine.findUniqueOrThrow({ where: { id: "r1" } });
    expect(stored.nextRunAt).toEqual(due);
  });

  it("treats another owner's routine as not found", async () => {
    await db.routine.create({
      data: { id: "r2", botId: "bot-2", name: "Theirs", ...routineData },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).routines.setEnabled({
        id: "r2",
        enabled: false,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import {
  enqueueLocalRoutines,
  drainLocalRoutine,
  localSchedulerTick,
} from "~/server/routines/local-scheduler";
import { RoutineRetryError } from "~/server/routines/errors";

const testDb = await createTestDb();
const { db } = testDb;
const clock = { date: new Date() };
const now = () => clock.date;
const run = vi.fn(async () => "ran" as const);
const deps = { db, now, run };
const dueAt = new Date("2027-03-01T09:00:00Z");

beforeEach(async () => {
  await testDb.reset();
  clock.date = new Date("2027-03-01T12:00:00Z");
  run.mockReset();
  run.mockResolvedValue("ran");
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
  await db.bot.create({
    data: {
      id: "bot-1",
      ownerId: "owner-1",
      name: "Zip",
      nameKey: "zip",
      palette: "teal",
      shape: "ghost",
      isMain: true,
    },
  });
  await db.routine.create({
    data: {
      id: "routine-1",
      botId: "bot-1",
      name: "Fixture",
      cron: "0 9 * * *",
      timezone: "UTC",
      prompt: "Do it",
      nextRunAt: dueAt,
    },
  });
});
afterAll(() => testDb.close());

describe("local durable scheduler", () => {
  it("atomically claims and persists one due occurrence then resumes it from the outbox", async () => {
    expect(await enqueueLocalRoutines(deps)).toBe(1);
    expect(await enqueueLocalRoutines(deps)).toBe(0);
    expect(await db.localRoutineDispatch.count()).toBe(1);
    expect(
      (await db.routine.findUniqueOrThrow({ where: { id: "routine-1" } }))
        .nextRunAt,
    ).toEqual(new Date("2027-03-02T09:00:00Z"));
    expect(run).not.toHaveBeenCalled();
    expect(await drainLocalRoutine(deps)).toBe(true);
    expect(await drainLocalRoutine(deps)).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({
      routineId: "routine-1",
      dueAt: dueAt.toISOString(),
      claimedAt: now().toISOString(),
    });
    expect((await db.localRoutineDispatch.findFirstOrThrow()).state).toBe(
      "done",
    );
  });

  it("rolls back the schedule advance if the durable outbox insert cannot commit", async () => {
    await db.localRoutineDispatch.create({
      data: {
        routineId: "routine-1",
        dueAt,
        claimedAt: now(),
        availableAt: now(),
      },
    });
    await expect(enqueueLocalRoutines(deps)).rejects.toThrow();
    expect(
      (await db.routine.findUniqueOrThrow({ where: { id: "routine-1" } }))
        .nextRunAt,
    ).toEqual(dueAt);
    expect(await db.localRoutineDispatch.count()).toBe(1);
  });

  it("retries only an explicit, safe busy failure after the delay", async () => {
    run.mockRejectedValueOnce(new RoutineRetryError());
    await localSchedulerTick(deps);
    expect((await db.localRoutineDispatch.findFirstOrThrow()).state).toBe(
      "pending",
    );
    expect(await drainLocalRoutine(deps)).toBe(false);
    clock.date = new Date(clock.date.getTime() + 61_000);
    expect(await drainLocalRoutine(deps)).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    expect((await db.localRoutineDispatch.findFirstOrThrow()).attempts).toBe(2);
  });

  it("does not replay an ambiguous invocation after process crash / lease expiry", async () => {
    run.mockRejectedValueOnce(new Error("uncertain"));
    await localSchedulerTick(deps);
    expect((await db.localRoutineDispatch.findFirstOrThrow()).state).toBe(
      "running",
    );
    clock.date = new Date(clock.date.getTime() + 8 * 60_000);
    await localSchedulerTick(deps);
    expect(run).toHaveBeenCalledTimes(1);
    expect((await db.localRoutineDispatch.findFirstOrThrow()).state).toBe(
      "interrupted",
    );
    expect(
      await db.run.count({
        where: { sourceId: "routine-1", status: "failed" },
      }),
    ).toBe(1);
  });

  it("does not queue disabled or deleted routines", async () => {
    await db.routine.update({
      where: { id: "routine-1" },
      data: { enabled: false },
    });
    expect(await enqueueLocalRoutines(deps)).toBe(0);
    await db.routine.update({
      where: { id: "routine-1" },
      data: { enabled: true },
    });
    await enqueueLocalRoutines(deps);
    await db.routine.delete({ where: { id: "routine-1" } });
    expect(await drainLocalRoutine(deps)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});

it("the additive migration keeps an existing routine and recorded run", async () => {
  const old = await createTestDb({ stopBefore: "0013_zipbot_local_routines" });
  try {
    await old.db.user.create({
      data: {
        id: "existing-owner",
        name: "Existing",
        email: "existing@example.invalid",
      },
    });
    await old.db.bot.create({
      data: {
        id: "existing-bot",
        ownerId: "existing-owner",
        name: "Zip",
        nameKey: "zip",
        palette: "teal",
        shape: "ghost",
        isMain: true,
      },
    });
    const routine = await old.db.routine.create({
      data: {
        botId: "existing-bot",
        name: "Existing",
        cron: "0 9 * * *",
        timezone: "UTC",
        prompt: "Keep",
        nextRunAt: dueAt,
      },
    });
    const recorded = await old.db.run.create({
      data: {
        botId: "existing-bot",
        source: "routine",
        sourceId: routine.id,
        status: "succeeded",
      },
    });
    await old.applyRemainingMigrations();
    expect(
      (await old.db.routine.findUniqueOrThrow({ where: { id: routine.id } }))
        .prompt,
    ).toBe("Keep");
    expect(
      (await old.db.run.findUniqueOrThrow({ where: { id: recorded.id } }))
        .status,
    ).toBe("succeeded");
    expect(await old.db.localRoutineDispatch.count()).toBe(0);
  } finally {
    await old.close();
  }
}, 60_000);

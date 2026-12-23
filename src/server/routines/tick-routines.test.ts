import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";
import { tickRoutines } from "~/server/routines/tick-routines";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

const now = new Date("2027-03-01T12:00:00Z");

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.create({
    data: { id: "owner-1", name: "One", email: "one@example.com" },
  });
  await db.bot.create({
    data: {
      id: "bot-1",
      ownerId: "owner-1",
      name: "Nova",
      nameKey: "nova",
      palette: "teal",
      shape: "ghost",
      isMain: true,
    },
  });
});

afterAll(async () => {
  await testDatabase.close();
});

function createRoutine(
  id: string,
  overrides: { enabled?: boolean; nextRunAt?: Date | null; cron?: string },
) {
  return db.routine.create({
    data: {
      id,
      botId: "bot-1",
      name: id,
      cron: overrides.cron ?? "0 9 * * *",
      timezone: "UTC",
      prompt: "Do it",
      enabled: overrides.enabled ?? true,
      nextRunAt: overrides.nextRunAt ?? null,
    },
  });
}

function collectSends() {
  const sent: RoutineFiredMessage[] = [];
  return {
    sent,
    sendRoutineFired: (message: RoutineFiredMessage) => {
      sent.push(message);
      return Promise.resolve();
    },
  };
}

describe("tickRoutines", () => {
  it("sends a due routine with its old due time and schedules the next run", async () => {
    const dueAt = new Date("2027-03-01T09:00:00Z");
    await createRoutine("due", { nextRunAt: dueAt });
    const { sent, sendRoutineFired } = collectSends();
    const result = await tickRoutines({ db, sendRoutineFired, now });
    expect(result).toEqual({ queued: 1 });
    expect(sent).toEqual([
      {
        routineId: "due",
        dueAt: dueAt.toISOString(),
        claimedAt: now.toISOString(),
      },
    ]);
    const stored = await db.routine.findUniqueOrThrow({ where: { id: "due" } });
    expect(stored.nextRunAt).toEqual(new Date("2027-03-02T09:00:00Z"));
  });

  it("skips disabled and future routines", async () => {
    await createRoutine("off", {
      enabled: false,
      nextRunAt: new Date("2027-03-01T09:00:00Z"),
    });
    await createRoutine("later", {
      nextRunAt: new Date("2027-03-02T09:00:00Z"),
    });
    const { sent, sendRoutineFired } = collectSends();
    expect(await tickRoutines({ db, sendRoutineFired, now })).toEqual({
      queued: 0,
    });
    expect(sent).toEqual([]);
  });

  it("sends once when two ticks start together", async () => {
    await createRoutine("due", { nextRunAt: new Date("2027-03-01T09:00:00Z") });
    const { sent, sendRoutineFired } = collectSends();
    await Promise.all([
      tickRoutines({ db, sendRoutineFired, now }),
      tickRoutines({ db, sendRoutineFired, now }),
    ]);
    expect(sent).toHaveLength(1);
  });

  it("sends once for a routine due several times since the last tick", async () => {
    await createRoutine("missed", {
      cron: "*/15 * * * *",
      nextRunAt: new Date("2027-03-01T10:00:00Z"),
    });
    const { sent, sendRoutineFired } = collectSends();
    await tickRoutines({ db, sendRoutineFired, now });
    expect(sent).toHaveLength(1);
    const stored = await db.routine.findUniqueOrThrow({
      where: { id: "missed" },
    });
    expect(stored.nextRunAt).toEqual(new Date("2027-03-01T12:15:00Z"));
  });

  it("still sends the others when one send fails, and logs it", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await createRoutine("a", { nextRunAt: new Date("2027-03-01T08:00:00Z") });
    await createRoutine("b", { nextRunAt: new Date("2027-03-01T09:00:00Z") });
    const sent: string[] = [];
    const result = await tickRoutines({
      db,
      now,
      sendRoutineFired: (message) => {
        if (message.routineId === "a") return Promise.reject(new Error("boom"));
        sent.push(message.routineId);
        return Promise.resolve();
      },
    });
    expect(sent).toEqual(["b"]);
    const failed = await db.routine.findUniqueOrThrow({ where: { id: "a" } });
    expect(failed.nextRunAt).toEqual(new Date("2027-03-01T08:00:00Z"));
    const sentOne = await db.routine.findUniqueOrThrow({ where: { id: "b" } });
    expect(sentOne.nextRunAt).toEqual(new Date("2027-03-02T09:00:00Z"));
    expect(result).toEqual({ queued: 1 });
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("skips a routine whose stored schedule no longer parses", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await createRoutine("bad", {
      cron: "not a cron",
      nextRunAt: new Date("2027-03-01T08:00:00Z"),
    });
    await createRoutine("good", {
      nextRunAt: new Date("2027-03-01T09:00:00Z"),
    });
    const { sent, sendRoutineFired } = collectSends();
    await tickRoutines({ db, sendRoutineFired, now });
    expect(sent.map((message) => message.routineId)).toEqual(["good"]);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("still sends the others when one claim fails", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await createRoutine("a", { nextRunAt: new Date("2027-03-01T08:00:00Z") });
    await createRoutine("b", { nextRunAt: new Date("2027-03-01T09:00:00Z") });
    // The first claim call belongs to routine a: calls start in query order.
    const spy = vi
      .spyOn(db.routine, "updateMany")
      .mockRejectedValueOnce(new Error("db down"));
    const { sent, sendRoutineFired } = collectSends();
    const result = await tickRoutines({ db, sendRoutineFired, now });
    spy.mockRestore();
    expect(result).toEqual({ queued: 1 });
    expect(sent.map((message) => message.routineId)).toEqual(["b"]);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("logs a failed rollback without throwing", async () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    await createRoutine("a", { nextRunAt: new Date("2027-03-01T08:00:00Z") });
    const original = db.routine.updateMany.bind(db.routine);
    const spy = vi
      .spyOn(db.routine, "updateMany")
      .mockImplementationOnce((args) => original(args))
      .mockRejectedValueOnce(new Error("db down"));
    const result = await tickRoutines({
      db,
      now,
      sendRoutineFired: () => Promise.reject(new Error("boom")),
    });
    spy.mockRestore();
    expect(result).toEqual({ queued: 0 });
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});

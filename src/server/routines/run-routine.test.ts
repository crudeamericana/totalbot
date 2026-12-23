import { afterAll, vi, beforeEach, describe, expect, it } from "vitest";
import { createAgentTest } from "~/server/testing/agent-test";
import { createFakeRedis } from "~/server/testing/fake-redis";
import { RoutineRetryError } from "~/server/routines/errors";
import { runRoutine } from "~/server/routines/run-routine";

const agentTest = await createAgentTest();
const { db, botId, setup, runs } = agentTest;

const now = new Date("2027-01-01T08:05:00.000Z");
const message = {
  routineId: "routine-1",
  dueAt: "2027-01-01T08:00:00.000Z",
  claimedAt: "2027-01-01T08:00:00.000Z",
};

beforeEach(async () => {
  await agentTest.seed();
  await db.routine.create({
    data: {
      id: "routine-1",
      botId,
      name: "Morning",
      cron: "0 8 * * *",
      timezone: "UTC",
      prompt: "Summarize my day",
    },
  });
});

afterAll(async () => {
  await agentTest.close();
});

describe("runRoutine", () => {
  it("runs one routine turn and saves the prompt with its routine", async () => {
    const { deps } = setup([{ text: "Here is your day" }]);
    const result = await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    expect(result).toBe("ran");
    const [run] = await runs();
    expect(run).toMatchObject({
      source: "routine",
      sourceId: "routine-1",
      status: "succeeded",
    });
    const saved = await db.message.findFirst({ where: { role: "user" } });
    expect(saved?.metadata).toEqual({
      routine: { id: "routine-1", name: "Morning" },
    });
    expect(saved?.parts).toEqual([{ type: "text", text: "Summarize my day" }]);
  });

  it("treats a redelivered message as a duplicate", async () => {
    const { deps } = setup([{ text: "Once" }, { text: "Twice" }]);
    const store = createFakeRedis().store;
    await runRoutine(message, { db, store, agentDeps: deps, now });
    const again = await runRoutine(message, {
      db,
      store,
      agentDeps: deps,
      now,
    });
    expect(again).toBe("duplicate");
    expect(await runs()).toHaveLength(1);
  });

  it("skips a deleted or disabled routine", async () => {
    const { deps } = setup([{ text: "No" }]);
    const store = createFakeRedis().store;
    await db.routine.update({
      where: { id: "routine-1" },
      data: { enabled: false },
    });
    expect(await runRoutine(message, { db, store, agentDeps: deps, now })).toBe(
      "skipped",
    );
    await db.routine.delete({ where: { id: "routine-1" } });
    expect(
      await runRoutine(
        { ...message, dueAt: "2027-01-02T08:00:00.000Z" },
        { db, store, agentDeps: deps, now },
      ),
    ).toBe("skipped");
    expect(await runs()).toHaveLength(0);
  });

  it("retries a busy bot and releases the key", async () => {
    const { deps, limiter } = setup([{ text: "No" }]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    const lock = await limiter.acquireBotLock(bot);
    const store = createFakeRedis().store;
    await expect(
      runRoutine(message, { db, store, agentDeps: deps, now }),
    ).rejects.toBeInstanceOf(RoutineRetryError);
    expect(
      await store.get(
        `botstack:routine-run:${message.routineId}:${message.dueAt}`,
      ),
    ).toBeNull();
    expect(await runs()).toHaveLength(0);
    await lock.release();
  });

  it("records a skipped run once a busy bot is 11 minutes past its claim", async () => {
    const { deps, limiter } = setup([{ text: "No" }]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    const lock = await limiter.acquireBotLock(bot);
    const late = new Date("2027-01-01T08:11:00.000Z");
    const result = await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now: late,
    });
    expect(result).toBe("ran");
    const [run] = await runs();
    expect(run).toMatchObject({
      source: "routine",
      sourceId: "routine-1",
      status: "failed",
      error: "Skipped this run because Nova was busy.",
    });
    await lock.release();
  });

  it("returns ran with the failed Run when the model fails", async () => {
    const { deps } = setup([
      { text: "Let me", error: new Error("provider down") },
    ]);
    const result = await runRoutine(message, {
      db,
      store: createFakeRedis().store,
      agentDeps: deps,
      now,
    });
    expect(result).toBe("ran");
    const [run] = await runs();
    expect(run?.status).toBe("failed");
  });

  it("still retries a busy bot exactly 10 minutes after its claim", async () => {
    const { deps, limiter } = setup([{ text: "No" }]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    const lock = await limiter.acquireBotLock(bot);
    await expect(
      runRoutine(message, {
        db,
        store: createFakeRedis().store,
        agentDeps: deps,
        now: new Date("2027-01-01T08:10:00.000Z"),
      }),
    ).rejects.toBeInstanceOf(RoutineRetryError);
    await lock.release();
  });

  it("retries a busy bot claimed 14 minutes late until 10 minutes after the claim", async () => {
    const { deps, limiter } = setup([{ text: "No" }]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    const lock = await limiter.acquireBotLock(bot);
    const lateClaim = { ...message, claimedAt: "2027-01-01T08:12:00.000Z" };
    const store = createFakeRedis().store;
    await expect(
      runRoutine(lateClaim, {
        db,
        store,
        agentDeps: deps,
        now: new Date("2027-01-01T08:14:00.000Z"),
      }),
    ).rejects.toBeInstanceOf(RoutineRetryError);
    expect(await runs()).toHaveLength(0);
    expect(
      await runRoutine(lateClaim, {
        db,
        store,
        agentDeps: deps,
        now: new Date("2027-01-01T08:22:01.000Z"),
      }),
    ).toBe("ran");
    const [run] = await runs();
    expect(run).toMatchObject({
      status: "failed",
      error: "Skipped this run because Nova was busy.",
    });
    await lock.release();
  });

  it("runs on redelivery after the routine could not be loaded", async () => {
    const { deps } = setup([{ text: "Here" }]);
    const store = createFakeRedis().store;
    const find = vi
      .spyOn(db.routine, "findUnique")
      .mockRejectedValueOnce(new Error("db down"));
    await expect(
      runRoutine(message, { db, store, agentDeps: deps, now }),
    ).rejects.toThrow("db down");
    find.mockRestore();
    expect(await runRoutine(message, { db, store, agentDeps: deps, now })).toBe(
      "ran",
    );
    expect(await runs()).toHaveLength(1);
  });

  it("releases the key when the skipped Run cannot be written", async () => {
    const { deps, limiter } = setup([{ text: "No" }]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    const lock = await limiter.acquireBotLock(bot);
    const store = createFakeRedis().store;
    const create = vi
      .spyOn(db.run, "create")
      .mockRejectedValueOnce(new Error("db down"));
    await expect(
      runRoutine(message, {
        db,
        store,
        agentDeps: deps,
        now: new Date("2027-01-01T08:11:00.000Z"),
      }),
    ).rejects.toThrow("db down");
    create.mockRestore();
    expect(
      await store.get(
        `botstack:routine-run:${message.routineId}:${message.dueAt}`,
      ),
    ).toBeNull();
    await lock.release();
  });
});

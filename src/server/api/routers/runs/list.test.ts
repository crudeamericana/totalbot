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

describe("runs.list", () => {
  it("lists routine runs newest first with names, excluding chat runs", async () => {
    await db.routine.create({
      data: { id: "r1", botId: "bot-1", name: "Morning", ...routineData },
    });
    await db.run.createMany({
      data: [
        {
          id: "a",
          botId: "bot-1",
          source: "routine",
          sourceId: "r1",
          status: "succeeded",
          startedAt: new Date("2027-01-01T08:00:00Z"),
          finishedAt: new Date("2027-01-01T08:01:00Z"),
        },
        {
          id: "b",
          botId: "bot-1",
          source: "routine",
          sourceId: "r1",
          status: "failed",
          error: "Boom.",
          startedAt: new Date("2027-01-02T08:00:00Z"),
          finishedAt: new Date("2027-01-02T08:01:00Z"),
        },
        {
          id: "c",
          botId: "bot-1",
          source: "chat",
          status: "succeeded",
          startedAt: new Date("2027-01-03T08:00:00Z"),
        },
      ],
    });
    const rows = await createTestCaller({ db, userId: "owner-1" }).runs.list({
      botId: "bot-1",
    });
    expect(rows).toEqual([
      {
        id: "b",
        sourceName: "Morning",
        status: "failed",
        startedAt: new Date("2027-01-02T08:00:00Z"),
        finishedAt: new Date("2027-01-02T08:01:00Z"),
        error: "Boom.",
      },
      {
        id: "a",
        sourceName: "Morning",
        status: "succeeded",
        startedAt: new Date("2027-01-01T08:00:00Z"),
        finishedAt: new Date("2027-01-01T08:01:00Z"),
        error: null,
      },
    ]);
  });

  it("lists trigger runs with routine runs, newest first, and fails stale ones", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2027-01-03T08:07:00Z"),
    });
    await db.routine.create({
      data: { id: "r1", botId: "bot-1", name: "Morning", ...routineData },
    });
    await db.triggerSubscription.create({
      data: {
        id: "t1",
        botId: "bot-1",
        composioTriggerId: "ti_1",
        triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
        toolkitSlug: "gmail",
        name: "New Gmail message",
      },
    });
    await db.run.createMany({
      data: [
        {
          id: "a",
          botId: "bot-1",
          source: "routine",
          sourceId: "r1",
          status: "succeeded",
          startedAt: new Date("2027-01-01T08:00:00Z"),
        },
        {
          id: "b",
          botId: "bot-1",
          source: "trigger",
          sourceId: "t1",
          status: "running",
          startedAt: new Date("2027-01-03T08:00:00Z"),
        },
        {
          id: "c",
          botId: "bot-1",
          source: "trigger",
          status: "succeeded",
          startedAt: new Date("2027-01-02T08:00:00Z"),
        },
      ],
    });
    const rows = await createTestCaller({ db, userId: "owner-1" }).runs.list({
      botId: "bot-1",
    });
    expect(rows.map((row) => [row.id, row.sourceName, row.status])).toEqual([
      ["b", "New Gmail message", "failed"],
      ["c", "Trigger", "succeeded"],
      ["a", "Morning", "succeeded"],
    ]);
  });

  it("reports a stale running run as failed", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2027-01-01T08:07:00Z"),
    });
    await db.routine.create({
      data: { id: "r1", botId: "bot-1", name: "Morning", ...routineData },
    });
    await db.run.create({
      data: {
        id: "a",
        botId: "bot-1",
        source: "routine",
        sourceId: "r1",
        status: "running",
        startedAt: new Date("2027-01-01T08:00:00Z"),
      },
    });
    const rows = await createTestCaller({ db, userId: "owner-1" }).runs.list({
      botId: "bot-1",
    });
    expect(rows[0]?.status).toBe("failed");
    expect(rows[0]?.error).toBe("Stopped before it finished.");
  });

  it("keeps a failed run's own error", async () => {
    await db.run.create({
      data: {
        id: "a",
        botId: "bot-1",
        source: "routine",
        status: "failed",
        error: "Couldn't send to Telegram. Reconnect it in Settings.",
      },
    });
    const rows = await createTestCaller({ db, userId: "owner-1" }).runs.list({
      botId: "bot-1",
    });
    expect(rows[0]?.error).toBe(
      "Couldn't send to Telegram. Reconnect it in Settings.",
    );
  });

  it("gives a failed run without an error a sentence", async () => {
    await db.run.create({
      data: { id: "a", botId: "bot-1", source: "routine", status: "failed" },
    });
    const rows = await createTestCaller({ db, userId: "owner-1" }).runs.list({
      botId: "bot-1",
    });
    expect(rows[0]?.error).toBe("Stopped before it finished.");
  });

  it("caps the list at 20", async () => {
    await db.run.createMany({
      data: Array.from({ length: 25 }, (_, index) => ({
        botId: "bot-1",
        source: "routine" as const,
        status: "succeeded" as const,
        startedAt: new Date(Date.UTC(2027, 0, 1, 0, index)),
      })),
    });
    const rows = await createTestCaller({ db, userId: "owner-1" }).runs.list({
      botId: "bot-1",
    });
    expect(rows).toHaveLength(20);
  });

  it("treats another owner's bot as not found", async () => {
    await expect(
      createTestCaller({ db, userId: "owner-1" }).runs.list({ botId: "bot-2" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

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

describe("routines.list", () => {
  it("lists the bot's routines oldest first, with the schedule in words", async () => {
    await db.routine.createMany({
      data: [
        {
          id: "r-new",
          botId: "bot-1",
          name: "Newer",
          ...routineData,
          createdAt: new Date("2027-01-02T00:00:00Z"),
        },
        {
          id: "r-old",
          botId: "bot-1",
          name: "Older",
          ...routineData,
          outputChannels: ["slack", "telegram"],
          enabled: false,
          createdAt: new Date("2027-01-01T00:00:00Z"),
        },
      ],
    });
    const rows = await createTestCaller({
      db,
      userId: "owner-1",
    }).routines.list({ botId: "bot-1" });
    expect(rows).toEqual([
      {
        id: "r-old",
        name: "Older",
        schedule: "Every day at 8:00",
        channels: ["slack", "telegram"],
        channelNames: ["Slack", "Telegram"],
        enabled: false,
      },
      {
        id: "r-new",
        name: "Newer",
        schedule: "Every day at 8:00",
        channels: [],
        channelNames: [],
        enabled: true,
      },
    ]);
  });

  it("treats another owner's bot as not found", async () => {
    await expect(
      createTestCaller({ db, userId: "owner-1" }).routines.list({
        botId: "bot-2",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).routines.list({ botId: "bot-1" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const composio = vi.hoisted(() => ({
  enable: vi.fn(async (_id: string) => ({})),
  disable: vi.fn(async (_id: string) => ({})),
  delete: vi.fn(async (_id: string) => ({})),
}));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ triggers: composio }),
}));

const testDatabase = await createTestDb();
const { db } = testDatabase;

const subscriptionData = {
  triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
  toolkitSlug: "gmail",
};

beforeEach(async () => {
  await testDatabase.reset();
  composio.enable.mockReset();
  composio.disable.mockReset();
  composio.delete.mockReset();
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

afterAll(async () => {
  await testDatabase.close();
});

describe("triggers.list", () => {
  it("lists the bot's triggers oldest first with channel names", async () => {
    await db.triggerSubscription.createMany({
      data: [
        {
          id: "t2",
          botId: "bot-1",
          composioTriggerId: "ti_2",
          name: "Second",
          instructions: "Reply",
          outputChannels: ["telegram"],
          createdAt: new Date("2027-01-02T00:00:00Z"),
          ...subscriptionData,
        },
        {
          id: "t1",
          botId: "bot-1",
          composioTriggerId: "ti_1",
          name: "First",
          createdAt: new Date("2027-01-01T00:00:00Z"),
          ...subscriptionData,
        },
        {
          id: "t3",
          botId: "bot-2",
          composioTriggerId: "ti_3",
          name: "Theirs",
          ...subscriptionData,
        },
      ],
    });
    const rows = await createTestCaller({
      db,
      userId: "owner-1",
    }).triggers.list({
      botId: "bot-1",
    });
    expect(rows).toEqual([
      {
        id: "t1",
        name: "First",
        instructions: "",
        channels: [],
        channelNames: [],
        enabled: true,
      },
      {
        id: "t2",
        name: "Second",
        instructions: "Reply",
        channels: ["telegram"],
        channelNames: ["Telegram"],
        enabled: true,
      },
    ]);
  });

  it("treats another owner's bot as not found", async () => {
    await expect(
      createTestCaller({ db, userId: "owner-1" }).triggers.list({
        botId: "bot-2",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

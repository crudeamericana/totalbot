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

const create = (id: string, botId: string) =>
  db.triggerSubscription.create({
    data: {
      id,
      botId,
      composioTriggerId: `ti_${id}`,
      name: "Gmail",
      ...subscriptionData,
    },
  });

describe("triggers.setEnabled", () => {
  it("switches the trigger and returns its row", async () => {
    await create("t1", "bot-1");
    const row = await createTestCaller({
      db,
      userId: "owner-1",
    }).triggers.setEnabled({
      id: "t1",
      enabled: false,
    });
    expect(row.enabled).toBe(false);
    expect(composio.disable).toHaveBeenCalledWith("ti_t1");
  });

  it("reports a Composio failure with the switch copy and keeps the row", async () => {
    await create("t1", "bot-1");
    composio.disable.mockRejectedValueOnce(new Error("down"));
    await expect(
      createTestCaller({ db, userId: "owner-1" }).triggers.setEnabled({
        id: "t1",
        enabled: false,
      }),
    ).rejects.toMatchObject({ message: "Couldn't switch Gmail. Try again." });
    const stored = await db.triggerSubscription.findUniqueOrThrow({
      where: { id: "t1" },
    });
    expect(stored.enabled).toBe(true);
  });

  it("treats another owner's trigger as not found", async () => {
    await create("t2", "bot-2");
    await expect(
      createTestCaller({ db, userId: "owner-1" }).triggers.setEnabled({
        id: "t2",
        enabled: false,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(composio.disable).not.toHaveBeenCalled();
  });
});

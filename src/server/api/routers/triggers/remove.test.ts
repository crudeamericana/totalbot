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

describe("triggers.remove", () => {
  it("deletes the trigger and its runs", async () => {
    await create("t1", "bot-1");
    await db.run.create({
      data: {
        botId: "bot-1",
        source: "trigger",
        sourceId: "t1",
        status: "succeeded",
      },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).triggers.remove({ id: "t1" }),
    ).resolves.toEqual({ id: "t1" });
    expect(composio.delete).toHaveBeenCalledWith("ti_t1");
    expect(await db.triggerSubscription.count()).toBe(0);
    expect(await db.run.count()).toBe(0);
  });

  it("refuses while a run is in progress", async () => {
    await create("t1", "bot-1");
    await db.run.create({
      data: {
        botId: "bot-1",
        source: "trigger",
        sourceId: "t1",
        status: "running",
      },
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).triggers.remove({ id: "t1" }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This trigger is running. Try again when it finishes.",
    });
    expect(composio.delete).not.toHaveBeenCalled();
    expect(await db.triggerSubscription.count()).toBe(1);
  });

  it("treats another owner's trigger as not found", async () => {
    await create("t2", "bot-2");
    await expect(
      createTestCaller({ db, userId: "owner-1" }).triggers.remove({ id: "t2" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await db.triggerSubscription.count()).toBe(1);
  });
});

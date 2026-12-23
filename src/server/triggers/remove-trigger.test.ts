import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "~/server/errors";
import { removeTrigger } from "~/server/triggers/remove-trigger";
import {
  TriggerDeleteFailedError,
  TriggerRunningError,
} from "~/server/triggers/errors";
import { createTestDb } from "~/server/testing/test-db";

const composio = vi.hoisted(() => ({
  delete: vi.fn(async (_id: string) => ({ triggerId: "ti_1" })),
}));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ triggers: composio }),
}));

const testDatabase = await createTestDb();
const { db } = testDatabase;
const now = new Date("2026-12-18T12:00:00.000Z");

const removeInput = (ownerId = "owner-1") => ({
  subscriptionId: "sub-1",
  ownerId,
  now,
});

// Composio's client throws an APIError with the HTTP status on it.
class FakeApiError extends Error {
  constructor(readonly status: number) {
    super(`status ${status}`);
  }
}

const subscriptionCount = () => db.triggerSubscription.count();

beforeEach(async () => {
  await testDatabase.reset();
  composio.delete.mockReset();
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
  await db.triggerSubscription.create({
    data: {
      id: "sub-1",
      botId: "bot-1",
      composioTriggerId: "ti_1",
      triggerSlug: "GMAIL_NEW_GMAIL_MESSAGE",
      toolkitSlug: "gmail",
      name: "New Gmail message",
    },
  });
  await db.run.create({
    data: {
      botId: "bot-1",
      source: "trigger",
      sourceId: "sub-1",
      status: "succeeded",
    },
  });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("removeTrigger", () => {
  it("deletes in Composio, then the row and its trigger Runs", async () => {
    await db.run.create({
      data: { botId: "bot-1", source: "chat", status: "succeeded" },
    });
    await expect(removeTrigger(db, removeInput())).resolves.toEqual({
      id: "sub-1",
    });
    expect(composio.delete).toHaveBeenCalledWith("ti_1");
    expect(await subscriptionCount()).toBe(0);
    expect(await db.run.count({ where: { source: "trigger" } })).toBe(0);
    expect(await db.run.count({ where: { source: "chat" } })).toBe(1);
  });

  it("still deletes when Composio answers 404", async () => {
    composio.delete.mockRejectedValue(new FakeApiError(404));
    await removeTrigger(db, removeInput());
    expect(await subscriptionCount()).toBe(0);
  });

  it("deletes nothing when Composio fails another way", async () => {
    composio.delete.mockRejectedValue(new FakeApiError(500));
    const failure = await removeTrigger(db, removeInput()).catch(
      (error: Error) => error,
    );
    expect(failure).toBeInstanceOf(TriggerDeleteFailedError);
    expect(failure).toMatchObject({
      userMessage: "Couldn't delete New Gmail message. Try again.",
    });
    expect(await subscriptionCount()).toBe(1);
    expect(await db.run.count({ where: { source: "trigger" } })).toBe(1);
  });

  it("refuses while a Run is running, before any Composio call", async () => {
    await db.run.create({
      data: {
        botId: "bot-1",
        source: "trigger",
        sourceId: "sub-1",
        status: "running",
        startedAt: new Date(now.getTime() - 1000),
      },
    });
    await expect(removeTrigger(db, removeInput())).rejects.toBeInstanceOf(
      TriggerRunningError,
    );
    expect(composio.delete).not.toHaveBeenCalled();
    expect(await subscriptionCount()).toBe(1);
  });

  it("ignores a running Run that outlived any function", async () => {
    await db.run.create({
      data: {
        botId: "bot-1",
        source: "trigger",
        sourceId: "sub-1",
        status: "running",
        startedAt: new Date(now.getTime() - 60 * 60 * 1000),
      },
    });
    await removeTrigger(db, removeInput());
    expect(await subscriptionCount()).toBe(0);
  });

  it("does not find another owner's trigger", async () => {
    await expect(
      removeTrigger(db, removeInput("owner-2")),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(composio.delete).not.toHaveBeenCalled();
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { stopRequestKey } from "~/server/channels/_utils/web-chat-keys";
import { redis } from "~/server/clients/redis";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/redis", async () => {
  const { createFakeRedis } = await import("~/server/testing/fake-redis");
  return { redis: createFakeRedis().store };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
  await db.bot.create({
    data: {
      id: "bot-1",
      ownerId: "owner-1",
      name: "Nova",
      nameKey: "nova",
      shape: "ghost",
      palette: "teal",
    },
  });
  await db.thread.create({ data: { id: "thread-1", botId: "bot-1" } });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("chat.stop", () => {
  it("sets the stop flag on the caller's thread", async () => {
    await createTestCaller({ db, userId: "owner-1" }).chat.stop({
      threadId: "thread-1",
    });
    expect(await redis.get(stopRequestKey("thread-1"))).not.toBeNull();
  });

  it("treats another owner's thread as not found", async () => {
    await expect(
      createTestCaller({ db, userId: "owner-2" }).chat.stop({
        threadId: "thread-1",
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "We couldn't find that conversation.",
    });
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).chat.stop({ threadId: "thread-1" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

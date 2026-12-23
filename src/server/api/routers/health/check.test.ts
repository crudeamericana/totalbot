import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { redis } from "~/server/clients/redis";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/server/clients/redis", async () => {
  const { createFakeRedis } = await import("~/server/testing/fake-redis");
  return { redis: createFakeRedis().store };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDatabase.close();
});

describe("health.check", () => {
  it("reports the database and Redis as ok to an anonymous caller", async () => {
    await expect(createTestCaller({ db }).health.check()).resolves.toEqual({
      database: "ok",
      redis: "ok",
    });
  });

  it("reports Redis down, without its error text, while the database stays ok", async () => {
    vi.spyOn(redis, "ping").mockRejectedValue(new Error("secret-host:6379"));
    const result = await createTestCaller({ db }).health.check();
    expect(result).toEqual({ database: "ok", redis: "down" });
    expect(JSON.stringify(result)).not.toContain("secret-host");
  });

  it("reports the database down when the query fails", async () => {
    vi.spyOn(db, "$queryRaw").mockRejectedValue(new Error("password=hunter2"));
    const result = await createTestCaller({ db }).health.check();
    expect(result).toEqual({ database: "down", redis: "ok" });
  });

  it("counts a Redis ping that never answers as down after 2 seconds", async () => {
    vi.spyOn(redis, "ping").mockReturnValue(new Promise(() => undefined));
    const startedAt = Date.now();
    const result = await createTestCaller({ db }).health.check();
    expect(result).toEqual({ database: "ok", redis: "down" });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(1900);
  }, 10_000);
});

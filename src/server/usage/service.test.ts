import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import {
  DailyUsageLimitError,
  reserveModelCall,
  setDailyLimit,
  usageStatus,
  input,
  usageMode,
  lockUsageOwner,
  reserveWorkInLockedTransaction,
} from "./service";
describe("durable owner daily model-call cap", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  const now = new Date("2026-12-24T12:00:00Z"),
    next = new Date("2026-12-25T00:00:00Z");
  beforeAll(async () => {
    t = await createTestDb();
  }, 60000);
  beforeEach(async () => {
    await t.reset();
    for (const id of ["alpha", "beta"])
      await t.db.user.create({
        data: { id, name: id, email: id + "@example.test" },
      });
  });
  afterAll(async () => {
    await t?.close();
  });
  it("counts by owner/day and denies concurrent calls beyond limit", async () => {
    await setDailyLimit(t.db, "alpha", 2);
    expect(await usageStatus(t.db, "alpha", now)).toEqual({
      dailyLimit: 2,
      admitted: 0,
      resetAt: next,
      mode: usageMode(),
    });
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => reserveModelCall(t.db, "alpha", now)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(DailyUsageLimitError);
    expect(await usageStatus(t.db, "alpha", now)).toMatchObject({
      admitted: 2,
    });
    expect(await usageStatus(t.db, "beta", now)).toMatchObject({
      dailyLimit: 100,
      admitted: 0,
    });
    await reserveModelCall(t.db, "alpha", next);
    expect(await usageStatus(t.db, "alpha", next)).toMatchObject({
      dailyLimit: 2,
      admitted: 1,
    });
  });
  it("shares one budget across model and approved work admissions; rollback does not charge", async () => {
    await setDailyLimit(t.db,"alpha",2);
    await expect(t.db.$transaction(async tx=>{
      await lockUsageOwner(tx,"alpha");
      await reserveWorkInLockedTransaction(tx,"alpha",now);
      throw Error("rollback");
    })).rejects.toThrow("rollback");
    await reserveModelCall(t.db,"alpha",now);
    await t.db.$transaction(async tx=>{
      await lockUsageOwner(tx,"alpha");
      await reserveWorkInLockedTransaction(tx,"alpha",now);
    });
    await expect(reserveModelCall(t.db,"alpha",now)).rejects.toThrow(DailyUsageLimitError);
    expect(await usageStatus(t.db,"alpha",now)).toMatchObject({admitted:2});
    expect(await usageStatus(t.db,"beta",now)).toMatchObject({admitted:0});
  });
  it("lowered limit stops future calls; invalid or owner override inputs rejected", async () => {
    await reserveModelCall(t.db, "alpha", now);
    await reserveModelCall(t.db, "alpha", now);
    await setDailyLimit(t.db, "alpha", 1);
    await expect(reserveModelCall(t.db, "alpha", now)).rejects.toThrow(
      DailyUsageLimitError,
    );
    await setDailyLimit(t.db, "alpha", 3);
    await reserveModelCall(t.db, "alpha", now);
    expect(await usageStatus(t.db, "alpha", now)).toMatchObject({
      dailyLimit: 3,
      admitted: 3,
    });
    expect(input.safeParse({ action: "setLimit", dailyLimit: 0 }).success).toBe(
      false,
    );
    expect(
      input.safeParse({ action: "setLimit", dailyLimit: 1001 }).success,
    ).toBe(false);
    expect(
      input.safeParse({ action: "setLimit", dailyLimit: 5, ownerId: "beta" })
        .success,
    ).toBe(false);
  });
});

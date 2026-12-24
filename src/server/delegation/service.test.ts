import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import {
  delegate,
  delegationInput,
  recentDelegations,
  specialistList,
} from "./service";
const main = { id: "main", ownerId: "alpha" },
  specialist = { id: "specialist", ownerId: "alpha" },
  foreign = { id: "foreign", ownerId: "beta" };
describe("bounded specialist delegation", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  beforeAll(async () => {
    t = await createTestDb();
  }, 60000);
  beforeEach(async () => {
    await t.reset();
    for (const id of ["alpha", "beta"])
      await t.db.user.create({
        data: { id, name: id, email: id + "@example.test" },
      });
    for (const b of [main, specialist, foreign])
      await t.db.bot.create({
        data: {
          ...b,
          name: b.id,
          nameKey: b.id,
          palette: "teal",
          shape: "rocket",
          isMain: b.id === "main",
        },
      });
    for (const id of ["r1", "r2", "r3"])
      await t.db.run.create({
        data: { id, botId: main.id, source: "chat", status: "running" },
      });
  });
  afterAll(async () => {
    await t?.close();
  });
  it("lists only own optional assistants and scopes one exact brief per turn", async () => {
    expect(await specialistList(t.db, main)).toEqual([
      { id: specialist.id, name: specialist.id },
    ]);
    const exec = vi.fn(async () => "Review result");
    const brief = {
      specialistId: specialist.id,
      brief: "Review these two options",
    };
    const result = await delegate(t.db, main, "r1", brief, exec);
    expect(result).toMatchObject({
      state: "succeeded",
      result: "Review result",
    });
    expect(exec).toHaveBeenCalledExactlyOnceWith({
      specialistId: specialist.id,
      name: specialist.id,
      brief: brief.brief,
      signal: expect.any(AbortSignal),
    });
    expect(await delegate(t.db, main, "r1", brief, exec)).toMatchObject({
      state: "succeeded",
      result: "Review result",
    });
    await expect(
      delegate(t.db, main, "r1", { ...brief, brief: "different" }, exec),
    ).rejects.toThrow();
    expect(exec).toHaveBeenCalledTimes(1);
    expect(await recentDelegations(t.db, "alpha")).toEqual([
      expect.objectContaining({
        brief: brief.brief,
        result: "Review result",
        state: "succeeded",
      }),
    ]);
    expect(await recentDelegations(t.db, "beta")).toEqual([]);
  });
  it("rejects foreign, main/self, automation run and invalid fields before inference", async () => {
    const exec = vi.fn(async () => "never");
    const brief = { specialistId: specialist.id, brief: "Review" };
    await expect(
      delegate(t.db, main, "r1", { ...brief, specialistId: foreign.id }, exec),
    ).rejects.toThrow();
    await expect(
      delegate(t.db, main, "r1", { ...brief, specialistId: main.id }, exec),
    ).rejects.toThrow();
    await expect(
      delegate(t.db, specialist, "r1", brief, exec),
    ).rejects.toThrow();
    await t.db.run.update({ where: { id: "r1" }, data: { source: "routine" } });
    await expect(delegate(t.db, main, "r1", brief, exec)).rejects.toThrow();
    expect(
      delegationInput.safeParse({ ...brief, tools: ["send"] }).success,
    ).toBe(false);
    expect(exec).not.toHaveBeenCalled();
  });
  it("records failures once, never leaks errors or retries", async () => {
    const exec = vi.fn(async () => {
      throw Error("private");
    });
    const brief = { specialistId: specialist.id, brief: "Review" };
    expect(await delegate(t.db, main, "r1", brief, exec)).toMatchObject({
      state: "failed",
    });
    expect(await delegate(t.db, main, "r1", brief, exec)).toMatchObject({
      state: "failed",
      result: null,
    });
    expect(exec).toHaveBeenCalledTimes(1);
  });
  it("claims concurrent copies once and preserves result", async () => {
    const exec = vi.fn(async () => "done");
    const brief = { specialistId: specialist.id, brief: "Review" };
    await Promise.all([
      delegate(t.db, main, "r1", brief, exec),
      delegate(t.db, main, "r1", brief, exec),
    ]);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(await recentDelegations(t.db, "alpha")).toEqual([
      expect.objectContaining({ state: "succeeded" }),
    ]);
  });
});

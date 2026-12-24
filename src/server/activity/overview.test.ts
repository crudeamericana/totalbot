import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import { activityOverview } from "./overview";
describe("owner activity", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  const now = new Date("2026-12-24T12:00:00Z"),
    future = new Date("2026-12-24T13:00:00Z"),
    past = new Date("2026-12-24T11:00:00Z");
  beforeAll(async () => {
    t = await createTestDb();
    for (const ownerId of ["alpha", "beta"]) {
      const botId = ownerId + "-bot",
        specialistId = ownerId + "-specialist";
      await t.db.user.create({
        data: { id: ownerId, name: ownerId, email: ownerId + "@example.test" },
      });
      await t.db.bot.create({
        data: {
          id: botId,
          ownerId,
          name: "bot",
          nameKey: "bot",
          palette: "blue",
          shape: "star",
          isMain: true,
        },
      });
      await t.db.bot.create({
        data: {
          id: specialistId,
          ownerId,
          name: ownerId + "-editor",
          nameKey: "editor",
          palette: "blue",
          shape: "star",
        },
      });
      const routine = await t.db.routine.create({
        data: {
          botId,
          name: ownerId + " routine",
          cron: "0 13 * * *",
          timezone: "UTC",
          prompt: "PRIVATE PROMPT",
          nextRunAt: future,
        },
      });
      await t.db.triggerSubscription.create({
        data: {
          botId,
          name: ownerId + " trigger",
          composioTriggerId: ownerId + "-trigger",
          triggerSlug: "test",
          toolkitSlug: "gmail",
          instructions: "PRIVATE TRIGGER",
        },
      });
      await t.db.run.create({
        data: {
          botId,
          source: "routine",
          sourceId: routine.id,
          status: "succeeded",
          startedAt: past,
          finishedAt: past,
        },
      });
      await t.db.totalbotComputer.create({
        data: { ownerId, deviceHash: ownerId + "-PRIVATE" },
      });
      await t.db.totalbotJob.create({
        data: {
          id: ownerId + "-file",
          botId,
          ownerId,
          idem: "file",
          payload: { text: "PRIVATE FILE" },
          payloadHash: "hash",
          state: "waiting_approval",
          approvalExpires: future,
          createdAt: past,
        },
      });
      await t.db.zipbotAppAction.create({
        data: {
          id: ownerId + "-app",
          botId,
          ownerId,
          idem: "app",
          accountId: "PRIVATE ACCOUNT",
          accountLabel: "PRIVATE LABEL",
          accountCreatedAt: "today",
          payloadHash: "hash",
          state: "waiting_approval",
          expiresAt: ownerId === "alpha" ? past : future,
          createdAt: past,
        },
      });
      await t.db.zipbotDelegation.create({
        data: {
          id: ownerId + "-delegation",
          ownerId,
          parentId: botId,
          specialistId,
          specialistName: ownerId + " editor",
          runId: "run",
          brief: "PRIVATE BRIEF",
          result: "PRIVATE RESULT",
          state: "succeeded",
          deadline: future,
          startedAt: past,
        },
      });
    }
  }, 60000);
  afterAll(async () => {
    await t?.close();
  });
  it("only returns matching owner metadata; live pending counts ignore expired requests", async () => {
    const a = await activityOverview(t.db, "alpha", now);
    expect(a.main?.id).toBe("alpha-bot");
    expect(a.routines).toEqual([
      expect.objectContaining({ name: "alpha routine", nextRunAt: future }),
    ]);
    expect(a.triggers).toEqual([
      expect.objectContaining({ name: "alpha trigger" }),
    ]);
    expect(a.filePending).toBe(1);
    expect(a.appPending).toBe(0);
    expect(a.events).toHaveLength(4);
    expect(a.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "alpha routine", state: "succeeded" }),
        expect.objectContaining({ title: "Gmail labels", state: "expired" }),
        expect.objectContaining({
          title: "Second opinion: alpha editor",
          state: "succeeded",
        }),
        expect.objectContaining({
          title: "Computer file job",
          state: "waiting_approval",
        }),
      ]),
    );
    const json = JSON.stringify(a);
    expect(json).not.toContain("PRIVATE");
    expect(json).not.toContain("beta");
    expect(
      await t.db.zipbotAppAction.findUnique({
        where: { id: "alpha-app" },
        select: { state: true },
      }),
    ).toEqual({ state: "waiting_approval" });
    const b = await activityOverview(t.db, "beta", now);
    expect(b.appPending).toBe(1);
    expect(JSON.stringify(b)).not.toContain("alpha");
  });
});

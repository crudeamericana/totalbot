import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import { ownerAction, workerAction, ComputerDenied } from "./service";
import { payloadDigest } from "./contract";
describe("durable computer integration", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  beforeAll(async () => {
    t = await createTestDb();
    for (const id of ["alpha", "beta"]) {
      await t.db.user.create({
        data: { id, name: id, email: id + "@example.test" },
      });
      await t.db.bot.create({
        data: {
          id: id + "-bot",
          ownerId: id,
          name: id,
          nameKey: id,
          palette: "blue",
          shape: "star",
        },
      });
    }
  }, 60000);
  afterAll(async () => {
    if (t) await t.close();
  });
  it("scopes owner and device admission, gates work and records completion", async () => {
    const a = await ownerAction(t.db, "alpha", { action: "provision" });
    const b = await ownerAction(t.db, "beta", { action: "provision" });
    if (!a || !b || !("enrollment" in a) || !("enrollment" in b))
      throw Error("missing enrollment");
    const ea = await workerAction(t.db, a.enrollment!, { action: "enroll" });
    const eb = await workerAction(t.db, b.enrollment!, { action: "enroll" });
    if (!("device" in ea) || !("device" in eb)) throw Error("missing device");
    const deviceA = ea.device!,
      deviceB = eb.device!;
    await expect(
      workerAction(t.db, a.enrollment!, { action: "enroll" }),
    ).rejects.toThrow(ComputerDenied);
    const payload = { op: "write_file", path: "x.txt", text: "hello" } as const;
    await expect(
      ownerAction(t.db, "alpha", {
        action: "create",
        botId: "beta-bot",
        idem: "1",
        payload,
        requireApproval: true,
      }),
    ).rejects.toThrow(ComputerDenied);
    const queued = await ownerAction(t.db, "alpha", {
      action: "create",
      botId: "alpha-bot",
      idem: "1",
      payload,
      requireApproval: true,
    });
    if (!queued || !("id" in queued)) throw Error("missing job");
    const id = queued.id!;
    expect(queued.state).toBe("waiting_approval");
    expect(await workerAction(t.db, deviceA, { action: "lease" })).toEqual({
      job: null,
    });
    await expect(
      ownerAction(t.db, "beta", { action: "status", id }),
    ).rejects.toThrow(ComputerDenied);
    await expect(
      ownerAction(t.db, "alpha", {
        action: "approve",
        id,
        expectedHash: "0".repeat(64),
        approved: true,
      }),
    ).rejects.toThrow(ComputerDenied);
    await ownerAction(t.db, "alpha", {
      action: "approve",
      id,
      expectedHash: payloadDigest(payload),
      approved: true,
    });
    expect(await workerAction(t.db, deviceB, { action: "lease" })).toEqual({
      job: null,
    });
    await expect(ownerAction(t.db, "beta", { action: "wake" })).rejects.toThrow(
      ComputerDenied,
    );
    await expect(
      ownerAction(t.db, "alpha", { action: "wake" }),
    ).resolves.toEqual({ wakeClaimed: true });
    await expect(
      ownerAction(t.db, "alpha", { action: "wake" }),
    ).rejects.toThrow(ComputerDenied);
    const offer = await workerAction(t.db, deviceA, { action: "lease" });
    if (!("job" in offer) || !offer.job) throw Error("missing lease");
    const lease = offer.job.lease;
    await expect(
      workerAction(t.db, deviceB, { action: "running", id, lease }),
    ).rejects.toThrow(ComputerDenied);
    await workerAction(t.db, deviceA, { action: "running", id, lease });
    await workerAction(t.db, deviceA, {
      action: "succeeded",
      id,
      lease,
      result: { path: "x.txt", sha256: "0".repeat(64), bytes: 5 },
    });
    const status = await ownerAction(t.db, "alpha", { action: "status", id });
    expect(status).toMatchObject({
      state: "succeeded",
      events: [
        { state: "waiting_approval" },
        { state: "queued" },
        { state: "leased" },
        { state: "running" },
        { state: "succeeded" },
      ],
    });
    await ownerAction(t.db, "alpha", { action: "disable" });
    await expect(
      workerAction(t.db, deviceA, { action: "lease" }),
    ).rejects.toThrow(ComputerDenied);
    const rotated = await ownerAction(t.db, "alpha", { action: "reenroll" });
    if (!rotated || !("enrollment" in rotated))
      throw Error("missing new enrollment");
    const device = await workerAction(t.db, rotated.enrollment!, {
      action: "enroll",
    });
    if (!("device" in device)) throw Error("missing replacement device");
    expect(
      await workerAction(t.db, device.device!, { action: "lease" }),
    ).toEqual({ job: null });
    await expect(
      workerAction(t.db, deviceA, { action: "lease" }),
    ).rejects.toThrow(ComputerDenied);
  }, 60000);
  it("reaps stale approvals offline, preserves active rows, and enforces queue quota", async () => {
    const ownerId = "stress";
    const botId = "stress-bot";
    await t.db.user.create({
      data: { id: ownerId, name: ownerId, email: "stress@example.test" },
    });
    await t.db.bot.create({
      data: {
        id: botId,
        ownerId,
        name: ownerId,
        nameKey: ownerId,
        palette: "blue",
        shape: "star",
      },
    });
    await ownerAction(t.db, ownerId, { action: "provision" });
    const payload = { op: "write_file", path: "x.txt", text: "hello" } as const;
    const create = (idem: string) =>
      ownerAction(t.db, ownerId, {
        action: "create",
        botId,
        idem,
        payload,
        requireApproval: true,
      });
    for (let i = 0; i < 20; i++) await create("old-" + i);
    await expect(create("over-cap")).rejects.toThrow(ComputerDenied);
    await t.db.totalbotJob.updateMany({
      where: { ownerId },
      data: { approvalExpires: new Date(0) },
    });
    const fresh = await create("fresh");
    if (!fresh || !("id" in fresh)) throw Error("missing job");
    expect(await create("fresh")).toEqual(fresh);
    const future = new Date(Date.now() + 3600000);
    await t.db.totalbotJob.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        id: "history-" + i,
        ownerId,
        botId,
        idem: "history-" + i,
        payload,
        payloadHash: payloadDigest(payload),
        state: "cancelled",
        createdAt: future,
      })),
    });
    const listed = await ownerAction(t.db, ownerId, { action: "list" });
    if (!listed || !("jobs" in listed) || !listed.jobs)
      throw Error("missing list");
    expect(listed.jobs).toHaveLength(50);
    expect(listed.jobs[0]).toMatchObject({
      id: fresh.id,
      state: "waiting_approval",
    });
    expect(
      await t.db.totalbotJob.count({
        where: { ownerId, state: "waiting_approval" },
      }),
    ).toBe(1);
    expect(
      await t.db.totalbotJobEvent.count({
        where: { job: { ownerId }, state: "cancelled" },
      }),
    ).toBe(20);
  }, 60000);
});

import { randomUUID } from "node:crypto";
import { lockUsageOwner, reserveWorkInLockedTransaction } from "~/server/usage/service";
import type { PrismaClient, Prisma } from "~/generated/prisma/client";
import type { z } from "zod";
import {
  digest,
  token,
  payloadDigest,
  jobPayload,
  ownerInput,
  workerInput,
  terminal,
} from "./contract";

export class ComputerDenied extends Error {}
const reject = (): never => {
  throw new ComputerDenied("Computer request rejected");
};
const expiry = (ms: number) => new Date(Date.now() + ms);
const event = async (
  tx: Prisma.TransactionClient,
  jobId: string,
  state: string,
) => tx.totalbotJobEvent.create({ data: { jobId, state } });
type OwnerInput = z.infer<typeof ownerInput>;
type WorkerInput = z.infer<typeof workerInput>;

// Every transition serializes on the owner's computer row. Never accept an
// owner identity from the worker or model. The owner route derives it from Better Auth.
const lock = async (tx: Prisma.TransactionClient, ownerId: string) => {
  await tx.$queryRaw`SELECT "ownerId" FROM "TotalbotComputer" WHERE "ownerId"=${ownerId} FOR UPDATE`;
  return tx.totalbotComputer.findUnique({ where: { ownerId } });
};
const safeJob = {
  id: true,
  botId: true,
  state: true,
  payload: true,
  payloadHash: true,
  approvalExpires: true,
  approvedAt: true,
  createdAt: true,
  result: true,
} as const;

// Run under the same owner-row lock, even if the computer is offline.
async function reapExpired(tx: Prisma.TransactionClient, ownerId: string) {
  const expired = await tx.totalbotJob.findMany({
    where: {
      ownerId: ownerId,
      state: { in: ["leased", "running"] },
      leaseExpires: { lte: new Date() },
    },
    select: { id: true },
  });
  for (const j of expired) {
    await tx.totalbotJob.update({
      where: { id: j.id },
      data: {
        state: "failed",
        result: { reason: "Lease expired; reconcile before retry" },
        leaseHash: null,
        leaseExpires: null,
      },
    });
    await event(tx, j.id, "failed");
  }
  const waiting = await tx.totalbotJob.findMany({
    where: {
      ownerId: ownerId,
      state: "waiting_approval",
      approvalExpires: { lte: new Date() },
    },
    select: { id: true },
  });
  for (const j of waiting) {
    await tx.totalbotJob.update({
      where: { id: j.id },
      data: { state: "cancelled" },
    });
    await event(tx, j.id, "cancelled");
  }
}

export async function ownerAction(
  db: PrismaClient,
  ownerId: string,
  input: OwnerInput,
) {
  return db.$transaction(async (tx) => {
    if (["wake","create","approve"].includes(input.action)) await lockUsageOwner(tx,ownerId);
    if (input.action === "provision") {
      // Provisioning does not rotate an existing device invisibly.
      if (await lock(tx, ownerId)) return reject();
      const enrollment = token();
      await tx.totalbotComputer.create({
        data: {
          ownerId,
          enrollmentHash: digest(enrollment),
          enrollmentExpires: expiry(600000),
        },
      });
      return { enrollment, expiresInSeconds: 600 };
    }
    const computer = await lock(tx, ownerId);
    if (computer) await reapExpired(tx, ownerId);
    if (input.action === "list") {
      // Active work must never be hidden by a burst of terminal jobs.
      const active = await tx.totalbotJob.findMany({
        where: { ownerId, state: { notIn: [...terminal] } },
        select: safeJob,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
      });
      const history = await tx.totalbotJob.findMany({
        where: { ownerId, state: { in: [...terminal] } },
        select: safeJob,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50 - active.length,
      });
      const jobs = [...active, ...history];
      return {
        computer: computer
          ? {
              disabled: computer.disabled,
              heartbeat: computer.heartbeat,
              deviceExpires: computer.deviceExpires,
            }
          : null,
        jobs,
      };
    }
    if (!computer) return reject();
    if (input.action === "wake") {
      // Reserve a single bounded external wake before calling the provider.
      // A lost response stays reserved, and is never automatically retried.
      if (
        computer.disabled ||
        !computer.deviceExpires ||
        computer.deviceExpires <= new Date() ||
        (computer.lastWakeAt &&
          Date.now() - computer.lastWakeAt.getTime() < 120000) ||
        !(await tx.totalbotJob.count({
          where: { ownerId, state: "queued" },
        })) ||
        (await tx.totalbotJob.count({
          where: { ownerId, state: { in: ["leased", "running"] } },
        }))
      )
        return reject();
      await reserveWorkInLockedTransaction(tx,ownerId);
      await tx.totalbotComputer.update({
        where: { ownerId },
        data: { lastWakeAt: new Date() },
      });
      return { wakeClaimed: true };
    }
    if (input.action === "reenroll") {
      // Never move queued work to a different machine silently. Refuse while
      // any job is nonterminal; the owner must finish/cancel and reconcile first.
      if (
        await tx.totalbotJob.count({
          where: { ownerId, state: { notIn: [...terminal] } },
        })
      )
        return reject();
      const enrollment = token();
      await tx.totalbotComputer.update({
        where: { ownerId },
        data: {
          disabled: false,
          deviceHash: null,
          deviceExpires: null,
          heartbeat: null,
          enrollmentHash: digest(enrollment),
          enrollmentExpires: expiry(600000),
        },
      });
      return { enrollment, expiresInSeconds: 600 };
    }
    if (input.action === "disable") {
      await tx.totalbotComputer.update({
        where: { ownerId },
        data: {
          disabled: true,
          deviceHash: null,
          deviceExpires: null,
          enrollmentHash: null,
          enrollmentExpires: null,
        },
      });
      const pending = await tx.totalbotJob.findMany({
        where: { ownerId, state: { notIn: [...terminal] } },
        select: { id: true },
      });
      for (const job of pending) {
        await tx.totalbotJob.update({
          where: { id: job.id },
          data: { state: "cancelled", leaseHash: null, leaseExpires: null },
        });
        await event(tx, job.id, "cancelled");
      }
      return { disabled: true };
    }
    if (input.action === "create") {
      if (
        computer.disabled ||
        !(await tx.bot.findFirst({
          where: { id: input.botId, ownerId },
          select: { id: true },
        }))
      )
        return reject();
      const payloadHash = payloadDigest(input.payload);
      const existing = await tx.totalbotJob.findUnique({
        where: { ownerId_idem: { ownerId, idem: input.idem } },
      });
      if (existing) {
        if (
          existing.botId !== input.botId ||
          existing.payloadHash !== payloadHash ||
          Boolean(existing.approvalExpires) !== input.requireApproval
        )
          return reject();
        return { id: existing.id, state: existing.state };
      }
      if (
        (await tx.totalbotJob.count({
          where: { ownerId, state: { notIn: [...terminal] } },
        })) >= 20
      )
        return reject();
      if (!input.requireApproval) await reserveWorkInLockedTransaction(tx,ownerId);
      const state = input.requireApproval ? "waiting_approval" : "queued";
      const job = await tx.totalbotJob.create({
        data: {
          id: randomUUID(),
          ownerId,
          botId: input.botId,
          idem: input.idem,
          payload: input.payload,
          payloadHash,
          state,
          approvalExpires: input.requireApproval ? expiry(900000) : null,
        },
      });
      await event(tx, job.id, state);
      return { id: job.id, state };
    }
    const job = await tx.totalbotJob.findFirst({
      where: { id: input.id, ownerId },
    });
    if (!job) return reject();
    if (input.action === "status")
      return tx.totalbotJob.findUnique({
        where: { id: job.id },
        select: {
          ...safeJob,
          events: { select: { state: true, at: true }, orderBy: { id: "asc" } },
        },
      });
    if (input.action === "cancel") {
      if (!terminal.has(job.state)) {
        await tx.totalbotJob.update({
          where: { id: job.id },
          data: { state: "cancelled", leaseHash: null, leaseExpires: null },
        });
        await event(tx, job.id, "cancelled");
      }
      return { state: terminal.has(job.state) ? job.state : "cancelled" };
    }
    if (
      computer.disabled ||
      job.state !== "waiting_approval" ||
      !job.approvalExpires ||
      job.approvalExpires <= new Date() ||
      job.payloadHash !== input.expectedHash ||
      payloadDigest(jobPayload.parse(job.payload)) !== input.expectedHash
    )
      return reject();
    if (input.approved) await reserveWorkInLockedTransaction(tx,ownerId);
    const state = input.approved ? "queued" : "cancelled";
    await tx.totalbotJob.update({
      where: { id: job.id },
      data: { state, approvedAt: input.approved ? new Date() : null },
    });
    await event(tx, job.id, state);
    return { state };
  });
}

export async function workerAction(
  db: PrismaClient,
  bearer: string,
  input: WorkerInput,
) {
  if (!bearer || bearer.length > 160) return reject();
  return db.$transaction(async (tx) => {
    const hash = digest(bearer);
    const found = await tx.totalbotComputer.findFirst({
      where:
        input.action === "enroll"
          ? { enrollmentHash: hash }
          : { deviceHash: hash },
      select: { ownerId: true },
    });
    if (!found) return reject();
    const c = await lock(tx, found.ownerId);
    if (!c || c.disabled) return reject();
    if (input.action === "enroll") {
      if (
        c.enrollmentHash !== hash ||
        !c.enrollmentExpires ||
        c.enrollmentExpires <= new Date()
      )
        return reject();
      const device = token();
      await tx.totalbotComputer.update({
        where: { ownerId: c.ownerId },
        data: {
          enrollmentHash: null,
          enrollmentExpires: null,
          deviceHash: digest(device),
          deviceExpires: expiry(86400000),
          heartbeat: new Date(),
        },
      });
      return { device, expiresInSeconds: 86400 };
    }
    if (
      c.deviceHash !== hash ||
      !c.deviceExpires ||
      c.deviceExpires <= new Date()
    )
      return reject();
    await tx.totalbotComputer.update({
      where: { ownerId: c.ownerId },
      data: { heartbeat: new Date() },
    });
    if (input.action === "lease") {
      await reapExpired(tx, c.ownerId);
      if (
        await tx.totalbotJob.count({
          where: { ownerId: c.ownerId, state: { in: ["leased", "running"] } },
        })
      )
        return { job: null };
      const j = await tx.totalbotJob.findFirst({
        where: { ownerId: c.ownerId, state: "queued" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      if (!j) return { job: null };
      const lease = token();
      await tx.totalbotJob.update({
        where: { id: j.id },
        data: {
          state: "leased",
          leaseHash: digest(lease),
          leaseExpires: expiry(45000),
        },
      });
      await event(tx, j.id, "leased");
      return { job: { id: j.id, lease, payload: jobPayload.parse(j.payload) } };
    }
    const job = await tx.totalbotJob.findFirst({
      where: { id: input.id, ownerId: c.ownerId },
    });
    if (
      !job ||
      job.leaseHash !== digest(input.lease) ||
      !job.leaseExpires ||
      job.leaseExpires <= new Date() ||
      terminal.has(job.state)
    )
      return reject();
    if (
      input.action === "heartbeat" &&
      ["leased", "running"].includes(job.state)
    ) {
      await tx.totalbotJob.update({
        where: { id: job.id },
        data: { leaseExpires: expiry(45000) },
      });
      return { ok: true };
    }
    if (input.action === "running" && job.state === "leased") {
      await tx.totalbotJob.update({
        where: { id: job.id },
        data: { state: "running", leaseExpires: expiry(45000) },
      });
      await event(tx, job.id, "running");
      return { ok: true };
    }
    if (
      (input.action === "succeeded" || input.action === "failed") &&
      job.state === "running"
    ) {
      const p = jobPayload.parse(job.payload);
      if (input.action === "succeeded" && input.result.path !== p.path)
        return reject();
      const result =
        input.action === "succeeded"
          ? input.result
          : { reason: "Worker reported failure" };
      await tx.totalbotJob.update({
        where: { id: job.id },
        data: {
          state: input.action,
          result,
          leaseHash: null,
          leaseExpires: null,
        },
      });
      await event(tx, job.id, input.action);
      return { ok: true };
    }
    return reject();
  });
}

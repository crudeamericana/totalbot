import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "~/generated/prisma/client";
import { z } from "zod";
export const delegationInput = z.strictObject({
  specialistId: z.string().min(1).max(160),
  brief: z.string().trim().min(1).max(4000),
});
type Parent = { id: string; ownerId: string };
type Executor = (input: {
  specialistId: string;
  name: string;
  brief: string;
  signal: AbortSignal;
}) => Promise<string>;
export const specialistList = (db: PrismaClient, parent: Parent) =>
  db.bot.findMany({
    where: { ownerId: parent.ownerId, isMain: false, id: { not: parent.id } },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
    take: 30,
  });
const view = {
  id: true,
  specialistName: true,
  brief: true,
  state: true,
  result: true,
  startedAt: true,
  finishedAt: true,
} as const;
export async function delegate(
  db: PrismaClient,
  parent: Parent,
  runId: string,
  original: unknown,
  execute: Executor,
  signal?: AbortSignal,
) {
  const input = delegationInput.parse(original);
  if (signal?.aborted) return { state: "failed" };
  const claimed = await db.$transaction(async (tx) => {
    const owners = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "user" WHERE id=${parent.ownerId} FOR UPDATE`;
    if (!owners.length) throw Error("Delegation unavailable");
    if (
      !(await tx.bot.findFirst({
        where: { id: parent.id, ownerId: parent.ownerId, isMain: true },
        select: { id: true },
      }))
    )
      throw Error("Delegation unavailable");
    const specialist = await tx.bot.findFirst({
      where: { id: input.specialistId, ownerId: parent.ownerId, isMain: false },
      select: { id: true, name: true },
    });
    if (!specialist || specialist.id === parent.id)
      throw Error("Delegation unavailable");
    if (
      !(await tx.run.findFirst({
        where: {
          id: runId,
          botId: parent.id,
          status: "running",
          source: "chat",
        },
        select: { id: true },
      }))
    )
      throw Error("Delegation unavailable");
    const prior = await tx.zipbotDelegation.findUnique({
      where: { ownerId_runId: { ownerId: parent.ownerId, runId } },
      select: { ...view, specialistId: true },
    });
    if (prior) {
      if (
        prior.specialistId !== input.specialistId ||
        prior.brief !== input.brief
      )
        throw Error("One delegation per turn");
      return { row: prior, fresh: false };
    }
    const now = new Date();
    await tx.zipbotDelegation.updateMany({
      where: {
        ownerId: parent.ownerId,
        state: "running",
        deadline: { lte: now },
      },
      data: { state: "failed", finishedAt: now },
    });
    if (
      (await tx.zipbotDelegation.count({
        where: { ownerId: parent.ownerId, state: "running" },
      })) >= 2
    )
      throw Error("Delegation busy");
    if (
      (await tx.zipbotDelegation.count({
        where: {
          ownerId: parent.ownerId,
          startedAt: { gte: new Date(now.getTime() - 86400000) },
        },
      })) >= 20
    )
      throw Error("Daily delegation limit");
    return {
      fresh: true,
      row: await tx.zipbotDelegation.create({
        data: {
          id: randomUUID(),
          ownerId: parent.ownerId,
          parentId: parent.id,
          specialistId: specialist.id,
          specialistName: specialist.name,
          runId,
          brief: input.brief,
          state: "running",
          deadline: new Date(now.getTime() + 45000),
        },
        select: view,
      }),
    };
  });
  if (!claimed.fresh) return claimed.row;
  const row = claimed.row;
  try {
    const bounded = AbortSignal.timeout(30000);
    const executionSignal = signal
      ? AbortSignal.any([signal, bounded])
      : bounded;
    if (executionSignal.aborted) throw Error("Stopped");
    const text = await execute({
      specialistId: input.specialistId,
      name: row.specialistName,
      brief: row.brief,
      signal: executionSignal,
    });
    if (executionSignal.aborted || !text.trim()) throw Error("Stopped");
    const result = text.slice(0, 8000);
    const completed = await db.zipbotDelegation.updateMany({
      where: {
        id: row.id,
        ownerId: parent.ownerId,
        state: "running",
        deadline: { gt: new Date() },
      },
      data: { state: "succeeded", result, finishedAt: new Date() },
    });
    if (completed.count === 1)
      return {
        id: row.id,
        state: "succeeded",
        specialistName: row.specialistName,
        result,
      };
  } catch {
    /* no retry; no provider error disclosure */
  }
  await db.zipbotDelegation.updateMany({
    where: { id: row.id, ownerId: parent.ownerId, state: "running" },
    data: { state: "failed", finishedAt: new Date() },
  });
  return { id: row.id, state: "failed" };
}
export async function recentDelegations(db: PrismaClient, ownerId: string) {
  const now = new Date();
  await db.zipbotDelegation.updateMany({
    where: { ownerId, state: "running", deadline: { lte: now } },
    data: { state: "failed", finishedAt: now },
  });
  return db.zipbotDelegation.findMany({
    where: { ownerId },
    select: view,
    orderBy: { startedAt: "desc" },
    take: 30,
  });
}

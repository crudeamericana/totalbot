import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { RoutineRetryError } from "~/server/routines/errors";
import { log } from "~/server/clients/log";
import { nextOccurrence } from "~/server/routines/schedule";
import type { RoutineFiredMessage } from "~/server/routines/routine-fired.schema";

const batch = 16;
const leaseMs = 7 * 60_000;
const retryMs = 60_000;
const retainMs = 7 * 24 * 60 * 60_000;

export type LocalSchedulerDeps = {
  db: PrismaClient;
  now: () => Date;
  run: (
    message: RoutineFiredMessage,
  ) => Promise<"ran" | "skipped" | "duplicate">;
};

// One atomic claim and outbox insert: no gap between advancing the schedule
// and persisting the occurrence. Missed intervals coalesce into one occurrence.
export async function enqueueLocalRoutines({ db, now }: LocalSchedulerDeps) {
  const at = now();
  const due = await db.routine.findMany({
    where: { enabled: true, nextRunAt: { lte: at } },
    orderBy: [{ nextRunAt: "asc" }, { id: "asc" }],
    take: batch,
    select: { id: true, cron: true, timezone: true, nextRunAt: true },
  });
  const queued: boolean[] = [];
  for (const r of due) {
    if (!r.nextRunAt) continue;
    const dueAt = r.nextRunAt;
    const next = (() => {
      try {
        return nextOccurrence({
          cron: r.cron,
          timezone: r.timezone,
          after: at,
        });
      } catch {
        log.warn("Local routine schedule is invalid", { routineId: r.id });
        return null;
      }
    })();
    if (!next) continue;
    const claimed = await db.$transaction(async (tx) => {
      const moved = await tx.routine.updateMany({
        where: {
          id: r.id,
          enabled: true,
          nextRunAt: dueAt,
          cron: r.cron,
          timezone: r.timezone,
        },
        data: { nextRunAt: next },
      });
      if (moved.count !== 1) return false;
      await tx.localRoutineDispatch.create({
        data: { routineId: r.id, dueAt, claimedAt: at, availableAt: at },
      });
      return true;
    });
    queued.push(claimed);
  }
  return queued.filter(Boolean).length;
}

// A crash after invocation is ambiguous: never repeat a possibly executed
// action. Keep an interrupted receipt, and surface a failed run if none exists.
async function recoverInterrupted(db: PrismaClient, now: Date) {
  const expired = await db.localRoutineDispatch.findMany({
    where: { state: "running", leaseUntil: { lte: now } },
    take: batch,
    orderBy: { leaseUntil: "asc" },
    include: { routine: { select: { botId: true } } },
  });
  for (const job of expired) {
    await db.$transaction(async (tx) => {
      const marked = await tx.localRoutineDispatch.updateMany({
        where: { id: job.id, state: "running", leaseUntil: job.leaseUntil },
        data: { state: "interrupted", finishedAt: now, leaseUntil: null },
      });
      if (marked.count !== 1) return;
      const run = await tx.run.findFirst({
        where: {
          botId: job.routine.botId,
          source: "routine",
          sourceId: job.routineId,
          startedAt: { gte: job.claimedAt, lte: now },
        },
      });
      if (!run)
        await tx.run.create({
          data: {
            botId: job.routine.botId,
            source: "routine",
            sourceId: job.routineId,
            status: "failed",
            finishedAt: now,
            error:
              "ZipBot stopped during this routine. It was not repeated to avoid duplicate actions.",
          },
        });
    });
  }
}

export async function drainLocalRoutine(deps: LocalSchedulerDeps) {
  const { db, now, run } = deps;
  const at = now();
  await recoverInterrupted(db, at);
  const job = await db.localRoutineDispatch.findFirst({
    where: { state: "pending", availableAt: { lte: at } },
    orderBy: [{ availableAt: "asc" }, { id: "asc" }],
  });
  if (!job) return false;
  const lease = new Date(at.getTime() + leaseMs);
  const claimed = await db.localRoutineDispatch.updateMany({
    where: { id: job.id, state: "pending", availableAt: { lte: at } },
    data: { state: "running", leaseUntil: lease, attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return false;
  const where = { id: job.id, state: "running", leaseUntil: lease };
  try {
    await run({
      routineId: job.routineId,
      dueAt: job.dueAt.toISOString(),
      claimedAt: job.claimedAt.toISOString(),
    });
    await db.localRoutineDispatch.updateMany({
      where,
      data: { state: "done", finishedAt: now(), leaseUntil: null },
    });
  } catch (error) {
    // Only the explicit busy result promises that no new turn was started.
    // Any other error leaves the lease intact for fail-closed recovery.
    if (error instanceof RoutineRetryError) {
      await db.localRoutineDispatch.updateMany({
        where,
        data: {
          state: "pending",
          availableAt: new Date(now().getTime() + retryMs),
          leaseUntil: null,
        },
      });
    } else {
      log.warn("Local routine dispatch interrupted", {
        routineId: job.routineId,
      });
    }
  }
  return true;
}

export async function localSchedulerTick(deps: LocalSchedulerDeps) {
  await enqueueLocalRoutines(deps);
  await drainLocalRoutine(deps);
  // Bounded pruning of old terminal receipts; pending/ambiguous work is never deleted.
  const old = await deps.db.localRoutineDispatch.findMany({
    where: {
      state: { in: ["done", "interrupted"] },
      finishedAt: { lt: new Date(deps.now().getTime() - retainMs) },
    },
    take: batch,
    select: { id: true },
  });
  if (old.length)
    await deps.db.localRoutineDispatch.deleteMany({
      where: { id: { in: old.map((x) => x.id) } },
    });
}

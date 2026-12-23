import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { log } from "~/server/clients/log";
import {
  InvalidCronError,
  InvalidTimeZoneError,
} from "~/server/routines/errors";
import {
  routineFiredMessage,
  type RoutineFiredMessage,
} from "~/server/routines/routine-fired.schema";
import { nextOccurrence } from "~/server/routines/schedule";

type TickDeps = {
  db: PrismaClient;
  sendRoutineFired: (message: RoutineFiredMessage) => Promise<void>;
  now: Date;
};

type DueRoutine = {
  id: string;
  cron: string;
  timezone: string;
  nextRunAt: Date | null;
};

function nextRunOrNull(deps: TickDeps, routine: DueRoutine): Date | null {
  try {
    return nextOccurrence({
      cron: routine.cron,
      timezone: routine.timezone,
      after: deps.now,
    });
  } catch (error) {
    log.error("routine tick failed", {
      routineId: routine.id,
      reason:
        error instanceof InvalidCronError ||
        error instanceof InvalidTimeZoneError
          ? "invalid schedule"
          : "unknown",
    });
    return null;
  }
}

// Compare-and-set on nextRunAt; null means the database call failed (logged).
async function moveNextRunAt(
  deps: TickDeps,
  move: { routineId: string; from: Date; to: Date; reason: string },
): Promise<number | null> {
  try {
    const result = await deps.db.routine.updateMany({
      where: { id: move.routineId, nextRunAt: move.from },
      data: { nextRunAt: move.to },
    });
    return result.count;
  } catch (error) {
    log.error("routine tick failed", {
      routineId: move.routineId,
      reason: move.reason,
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return null;
  }
}

// Returns whether this tick queued the routine; no error escapes per routine.
async function claimAndSend(
  deps: TickDeps,
  routine: DueRoutine,
): Promise<boolean> {
  const dueAt = routine.nextRunAt;
  if (!dueAt) return false;
  const next = nextRunOrNull(deps, routine);
  if (!next) return false;
  const claimed = await moveNextRunAt(deps, {
    routineId: routine.id,
    from: dueAt,
    to: next,
    reason: "claim failed",
  });
  if (claimed !== 1) return false;
  try {
    await deps.sendRoutineFired(
      routineFiredMessage.parse({
        routineId: routine.id,
        dueAt: dueAt.toISOString(),
        claimedAt: deps.now.toISOString(),
      }),
    );
    return true;
  } catch {
    log.error("routine tick failed", {
      routineId: routine.id,
      reason: "send failed",
    });
    // Give the claim back so the next tick retries instead of dropping the run.
    await moveNextRunAt(deps, {
      routineId: routine.id,
      from: next,
      to: dueAt,
      reason: "rollback failed",
    });
    return false;
  }
}

export async function tickRoutines(
  deps: TickDeps,
): Promise<{ queued: number }> {
  const due = await deps.db.routine.findMany({
    where: { enabled: true, nextRunAt: { lte: deps.now } },
    select: { id: true, cron: true, timezone: true, nextRunAt: true },
  });
  const results = await Promise.all(
    due.map((routine) => claimAndSend(deps, routine)),
  );
  return { queued: results.filter(Boolean).length };
}

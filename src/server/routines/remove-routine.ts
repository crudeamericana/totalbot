import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
import { NotFoundError } from "~/server/errors";
import { RoutineRunningError } from "~/server/routines/errors";

/**
 * Deletes a routine and its Runs in one transaction, refusing while one of them is running so
 * `finishTurn` never updates a deleted Run. Owner scope is required; `botId` narrows it further.
 */
export const removeRoutine = async (
  db: PrismaClient,
  input: { routineId: string; ownerId: string; botId?: string; now: Date },
): Promise<{ id: string }> => {
  const routine = await db.routine.findFirst({
    where: {
      id: input.routineId,
      bot: { ownerId: input.ownerId, ...(input.botId && { id: input.botId }) },
    },
    select: { id: true },
  });
  if (!routine) throw new NotFoundError("routine");
  const runs = await db.run.findMany({
    where: { source: "routine", sourceId: routine.id, status: "running" },
    select: { status: true, startedAt: true },
  });
  if (runs.some((run) => effectiveRunStatus(run, input.now) === "running"))
    throw new RoutineRunningError();
  await db.$transaction([
    db.run.deleteMany({ where: { source: "routine", sourceId: routine.id } }),
    db.routine.delete({ where: { id: routine.id } }),
  ]);
  return { id: routine.id };
};

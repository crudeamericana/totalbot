import type { z } from "zod";

import type { listRunsOutput } from "~/server/api/routers/runs/list.schema";

type TimedRun = Pick<
  z.infer<typeof listRunsOutput>[number],
  "status" | "startedAt" | "finishedAt"
>;

/**
 * "Took 42 s", "Took 3 min": how long a succeeded run took, never "0 s". A failed run has no duration,
 * since a skipped run never started and its sentence says what happened.
 */
export const runDuration = ({ status, startedAt, finishedAt }: TimedRun) => {
  if (status !== "succeeded" || finishedAt === null) return null;
  const seconds = (finishedAt.getTime() - startedAt.getTime()) / 1000;
  if (seconds < 60) return `Took ${Math.max(1, Math.round(seconds))} s`;
  return `Took ${Math.round(seconds / 60)} min`;
};

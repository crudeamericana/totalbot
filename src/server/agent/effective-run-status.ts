import "server-only";
import type { RunStatus } from "~/generated/prisma/enums";
import { staleRunMilliseconds } from "~/server/clients/turn-limits";

/**
 * A Run's status for readers. A `running` Run older than the route's maxDuration plus a minute outlived
 * any function that could finish it (it hit maxDuration or crashed before recording the end), so it failed.
 */
export const effectiveRunStatus = (
  run: { status: RunStatus; startedAt: Date },
  now: Date,
): RunStatus =>
  run.status === "running" &&
  now.getTime() - run.startedAt.getTime() > staleRunMilliseconds
    ? "failed"
    : run.status;

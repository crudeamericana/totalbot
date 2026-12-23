import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { log } from "~/server/clients/log";

/** After the end-of-turn save failed: fail the Run with `error` (human copy) if it is still `running`. */
export const closeUnsavedRun = async (
  db: PrismaClient,
  runId: string,
  error: string,
) => {
  await db.run
    .updateMany({
      where: { id: runId, status: "running" },
      data: { status: "failed", error, finishedAt: new Date() },
    })
    .catch((closeError: unknown) =>
      log.error("Closing an unsaved run failed", {
        runId,
        errorName:
          closeError instanceof Error ? closeError.name : "NonErrorFailure",
      }),
    );
};

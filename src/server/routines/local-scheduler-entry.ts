import "server-only";
import { env } from "~/env";
import { db } from "~/server/db";
import { redis } from "~/server/clients/redis";
import { runRoutine } from "~/server/routines/run-routine";
import { localSchedulerTick } from "~/server/routines/local-scheduler";
import { log } from "~/server/clients/log";
import { supportsLocalRoutineScheduler } from "./local-scheduler-policy";

declare global {
  var zipbotLocalSchedulerStarted: boolean | undefined;
}

export function startLocalScheduler() {
  // Explicit local launcher mode with local stores only. No hosted/background
  // invocation and no public HTTP scheduler route.
  if (
    !supportsLocalRoutineScheduler(env) ||
    globalThis.zipbotLocalSchedulerStarted
  )
    return;
  globalThis.zipbotLocalSchedulerStarted = true;
  const tick = async () => {
    try {
      await localSchedulerTick({
        db,
        now: () => new Date(),
        run: (message) =>
          runRoutine(message, { db, store: redis, now: new Date() }),
      });
    } catch {
      log.warn("Local scheduler could not finish; will retry");
    } finally {
      setTimeout(() => void tick(), 15_000).unref();
    }
  };
  setTimeout(() => void tick(), 1_000).unref();
}

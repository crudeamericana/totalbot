import { checkHealthOutput } from "./check.schema";
import { publicProcedure } from "~/server/api/trpc";
import { log } from "~/server/clients/log";
import { redis } from "~/server/clients/redis";

const deadlineMilliseconds = 2000;

const checkWithinDeadline = async (
  service: "database" | "redis",
  probe: () => Promise<unknown>,
) => {
  const pending: { timer?: ReturnType<typeof setTimeout> } = {};
  const deadline = new Promise<never>((_resolve, reject) => {
    pending.timer = setTimeout(
      () => reject(new Error(`${service} check timed out`)),
      deadlineMilliseconds,
    );
  });
  try {
    await Promise.race([probe(), deadline]);
    return "ok" as const;
  } catch (error) {
    log.error("Health check failed", {
      service,
      cause: error instanceof Error ? error.message : "non-error thrown",
    });
    return "down" as const;
  } finally {
    clearTimeout(pending.timer);
  }
};

/** Whether the database and Redis answer within 2 s each; the harness polls it after a deploy. Reveals no error text. */
export const check = publicProcedure
  .output(checkHealthOutput)
  .query(async ({ ctx }) => {
    const [database, redisStatus] = await Promise.all([
      checkWithinDeadline("database", () => ctx.db.$queryRaw`SELECT 1`),
      checkWithinDeadline("redis", () => redis.ping()),
    ]);
    return { database, redis: redisStatus };
  });

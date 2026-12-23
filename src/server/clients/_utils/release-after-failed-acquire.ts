import "server-only";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";
import type { RedisStore } from "~/server/clients/redis";
import { botLockTtlMilliseconds } from "~/server/clients/turn-limits";

export const releaseRetryMilliseconds = 2000;

// Past the lock's TTL the key has expired on its own, so retrying longer frees nothing.
export const releaseMaxAttempts = Math.ceil(
  botLockTtlMilliseconds / releaseRetryMilliseconds,
);

/**
 * Frees a bot lock whose SET failed or timed out. A paused Redis still runs that SET when it resumes,
 * so this deletes the key by token once Redis answers, retrying while it does not; never awaited.
 */
export const releaseAfterFailedAcquire = (
  store: RedisStore,
  lock: { key: string; token: string; botId: string },
) => {
  const attempt = (attemptNumber: number) => {
    store.deleteIfEquals(lock.key, lock.token).then(
      (deleted) => {
        if (deleted)
          log.info("Bot lock from a failed acquire was freed", {
            botId: lock.botId,
            attempts: attemptNumber,
          });
      },
      (error) => {
        if (attemptNumber >= releaseMaxAttempts) {
          log.warn("Bot lock cleanup gave up; the lock expires on its own", {
            botId: lock.botId,
            errorCode: errorCode(error),
          });
          return;
        }
        const timer = setTimeout(
          () => attempt(attemptNumber + 1),
          releaseRetryMilliseconds,
        );
        // Like the heartbeat, a background cleanup never keeps the process alive on its own.
        timer.unref();
      },
    );
  };
  attempt(1);
};

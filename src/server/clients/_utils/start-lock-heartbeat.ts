import "server-only";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";
import type { RedisStore } from "~/server/clients/redis";
import {
  botLockRenewMilliseconds,
  botLockTtlMilliseconds,
  turnMaxDurationSeconds,
} from "~/server/clients/turn-limits";

// No function lives past maxDuration, so a lock still beating after it belongs to a leaked turn.
const maxBeats = Math.ceil(
  (turnMaxDurationSeconds * 1000) / botLockRenewMilliseconds,
);

/** Renews a held bot lock until the returned stop is called. Renewal checks the token; a failed renewal and a lost lock each log once. */
export const startLockHeartbeat = (
  store: RedisStore,
  lock: { key: string; token: string; botId: string },
) => {
  const state = { beats: 0, warnedRenewalFailed: false };
  const warn = (message: string, failure?: Parameters<typeof errorCode>[0]) =>
    log.warn(message, {
      botId: lock.botId,
      errorCode: failure === undefined ? undefined : errorCode(failure),
    });
  const timer = setInterval(() => {
    state.beats += 1;
    if (state.beats > maxBeats) return clearInterval(timer);
    void store
      .expireIfEquals(lock.key, lock.token, botLockTtlMilliseconds)
      .then((renewed) => {
        if (renewed) return;
        // Losing the lock stops the heartbeat, so this logs at most once.
        clearInterval(timer);
        warn("Bot lock was lost before its turn ended");
      })
      .catch((error) => {
        // A renewal can fail on every beat while Redis is down; one line says so, and a later loss still logs.
        if (state.warnedRenewalFailed) return;
        state.warnedRenewalFailed = true;
        warn("Bot lock renewal failed", error);
      });
  }, botLockRenewMilliseconds);
  // The turn's own work keeps the process alive; the heartbeat alone never should.
  timer.unref();
  return () => clearInterval(timer);
};

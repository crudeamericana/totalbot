import "server-only";
import { errorCode } from "~/server/clients/_utils/error-code";
import { releaseAfterFailedAcquire } from "~/server/clients/_utils/release-after-failed-acquire";
import { startLockHeartbeat } from "~/server/clients/_utils/start-lock-heartbeat";
import { RedisUnavailableError } from "~/server/clients/errors";
import { log } from "~/server/clients/log";
import { redis, type RedisStore } from "~/server/clients/redis";
import { botLockTtlMilliseconds } from "~/server/clients/turn-limits";
import { BotBusyError, RateLimitedError } from "~/server/errors";

const hourMilliseconds = 60 * 60 * 1000;

// Defaults to tune once real usage shows what a normal owner needs.
export const rateLimitPolicies = {
  "model-step": { limit: 200, windowMilliseconds: hourMilliseconds },
  "routine-create": { limit: 20, windowMilliseconds: 24 * hourMilliseconds },
  "trigger-create": { limit: 20, windowMilliseconds: 24 * hourMilliseconds },
  "agent-mail-connect": { limit: 10, windowMilliseconds: hourMilliseconds },
} as const;

export type RateLimitPolicy = keyof typeof rateLimitPolicies;

export const createRateLimiter = (
  store: RedisStore,
  clock: () => number = Date.now,
) => {
  const enforceRateLimit = async (policy: RateLimitPolicy, ownerId: string) => {
    const { limit, windowMilliseconds } = rateLimitPolicies[policy];
    const key = `botstack:rate-limit:${policy}:${ownerId}`;
    try {
      const count = await store.incrementWithExpiry(key, windowMilliseconds);
      const remaining = await store.pTTL(key);
      // Belt and braces: a counter that somehow has no expiry would never reset, so give it one.
      const resetsInMilliseconds =
        remaining > 0 ? remaining : windowMilliseconds;
      if (remaining <= 0) await store.pExpire(key, windowMilliseconds);
      if (count > limit) {
        throw new RateLimitedError(new Date(clock() + resetsInMilliseconds), {
          now: new Date(clock()),
        });
      }
    } catch (error) {
      if (error instanceof RateLimitedError) throw error;
      // Fail open: an outage skips the limit rather than refuse the turn. The bot lock fails closed, so
      // a turn still cannot start without Redis. Never log the URL.
      log.warn("Rate limit check skipped because Redis failed", {
        policy,
        ownerId,
        errorCode: errorCode(error instanceof Error ? error : undefined),
      });
    }
  };

  // Held for a turn's whole life and renewed by a heartbeat; the caller releases it on finish, error or abort.
  const acquireBotLock = async (bot: { id: string; name: string }) => {
    const key = `botstack:bot-lock:${bot.id}`;
    const token = crypto.randomUUID();
    const acquired = await store
      .setIfAbsent(key, token, botLockTtlMilliseconds)
      .catch((error) => {
        log.warn("Bot lock unavailable because Redis failed", {
          botId: bot.id,
          errorCode: errorCode(error),
        });
        // The SET may have landed with its reply lost, or land when a paused Redis resumes; free it
        // rather than leave the bot busy for the TTL.
        releaseAfterFailedAcquire(store, { key, token, botId: bot.id });
        throw new RedisUnavailableError();
      });
    if (!acquired) throw new BotBusyError(bot.name);
    const stopHeartbeat = startLockHeartbeat(store, {
      key,
      token,
      botId: bot.id,
    });
    const state = { released: false };
    const release = async () => {
      if (state.released) return;
      state.released = true;
      stopHeartbeat();
      // Releasing is best effort: the TTL frees the lock if Redis fails here.
      const released = await store.deleteIfEquals(key, token).catch((error) => {
        log.warn("Bot lock release failed; it expires on its own", {
          botId: bot.id,
          errorCode: errorCode(error),
        });
        return true;
      });
      if (!released)
        log.warn("Bot lock was no longer held at release", { botId: bot.id });
    };
    return { release };
  };

  const withBotLock = async <T>(
    bot: { id: string; name: string },
    run: () => Promise<T>,
  ) => {
    const lock = await acquireBotLock(bot);
    try {
      return await run();
    } finally {
      await lock.release();
    }
  };

  return { enforceRateLimit, acquireBotLock, withBotLock };
};

/** runBotTurn takes the lock and charges model steps; the routine tools charge theirs. */
export const { enforceRateLimit, acquireBotLock } = createRateLimiter(redis);

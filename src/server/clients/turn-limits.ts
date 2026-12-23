import "server-only";

/** A turn's function may run this long: Vercel Hobby's ceiling. Each chat route's `maxDuration` equals it. */
export const turnMaxDurationSeconds = 300;

/** An unrenewed bot lock frees its bot this soon, so a crashed turn blocks the bot for a minute at most. */
export const botLockTtlMilliseconds = 60_000;

/** How often a live turn renews its lock; three beats fit in one TTL. */
export const botLockRenewMilliseconds = 20_000;

/** A channel turn stops this soon, leaving time inside `turnMaxDurationSeconds` to send what it has. */
export const channelTurnDeadlineMilliseconds =
  turnMaxDurationSeconds * 1000 - 25_000;

/** A `running` Run older than this outlived any function that could have finished it. */
export const staleRunMilliseconds = turnMaxDurationSeconds * 1000 + 60_000;

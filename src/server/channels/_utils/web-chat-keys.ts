import "server-only";

/** Redis key holding the resumable stream id of the thread's running turn. */
export const activeStreamKey = (threadId: string) =>
  `botstack:web-chat:active-stream:${threadId}`;

/** Held in the active-stream key from the moment a turn holds its lock until its stream is registered. */
export const settingUpStreamId = "setting-up";

/** Redis key a Stop press sets; the running turn polls it and aborts. */
export const stopRequestKey = (threadId: string) =>
  `botstack:web-chat:stop:${threadId}`;

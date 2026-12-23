import "server-only";
import { stopRequestKey } from "~/server/channels/_utils/web-chat-keys";
import type { WebChatDeps } from "~/server/channels/web-chat-deps";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";

/** Polls the thread's stop flag and aborts the turn when it is set. Returns a function that ends the polling. */
export const watchForStop = (
  deps: Pick<WebChatDeps, "store" | "stopPollMilliseconds">,
  threadId: string,
  controller: AbortController,
) => {
  const key = stopRequestKey(threadId);
  const state: {
    ended: boolean;
    warned: boolean;
    timer?: ReturnType<typeof setTimeout>;
  } = { ended: false, warned: false };
  const poll = async () => {
    const requested = await deps.store.get(key).catch((error: unknown) => {
      // Once per turn: a Redis outage would otherwise log every poll.
      if (!state.warned)
        log.warn("Stop checks skipped because Redis failed", {
          threadId,
          errorCode: errorCode(error instanceof Error ? error : undefined),
        });
      state.warned = true;
      return null;
    });
    if (state.ended) return;
    if (requested === null) {
      state.timer = setTimeout(poll, deps.stopPollMilliseconds);
      return;
    }
    state.ended = true;
    await deps.store.delete(key).catch(() => undefined);
    controller.abort();
  };
  state.timer = setTimeout(poll, deps.stopPollMilliseconds);
  return () => {
    state.ended = true;
    clearTimeout(state.timer);
  };
};

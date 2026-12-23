import "server-only";
import {
  activeStreamKey,
  settingUpStreamId,
} from "~/server/channels/_utils/web-chat-keys";
import type { WebChatDeps } from "~/server/channels/web-chat-deps";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";

/**
 * A stream for a reload that lands while the turn is still setting up: it is returned at once, so the page shows
 * the reply is coming, and carries the turn's stream once it is registered (or ends empty if the turn never streams).
 */
export const resumeAfterSetup = (
  deps: Pick<WebChatDeps, "store" | "streams" | "resumePollMilliseconds">,
  threadId: string,
) => {
  const key = activeStreamKey(threadId);
  // Bounded: the setting-up marker expires on its own, and the turn swaps it for its stream id or deletes it.
  const waitForStreamId = async (): Promise<string | null> => {
    const streamId = await deps.store.get(key);
    if (streamId !== settingUpStreamId) return streamId;
    await new Promise((resolve) =>
      setTimeout(resolve, deps.resumePollMilliseconds),
    );
    return waitForStreamId();
  };
  // An SSE comment right away, so the response starts (and the page shows Thinking…) before the turn streams.
  const { readable, writable } = new TransformStream<string, string>({
    start: (controller) => controller.enqueue(": setting up\n\n"),
  });
  void waitForStreamId()
    .then((streamId) =>
      streamId === null ? null : deps.streams.resumeExistingStream(streamId),
    )
    .then((stream) => (stream ? stream.pipeTo(writable) : writable.close()))
    .catch((error: unknown) => {
      log.warn("Web chat could not resume a stream after setup", {
        threadId,
        errorCode: errorCode(error instanceof Error ? error : undefined),
      });
      return writable.abort().catch(() => undefined);
    });
  return readable;
};

import "server-only";
import {
  createUIMessageStreamResponse,
  generateId,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { userMessageOf } from "~/server/agent/_utils/user-message-of";
import type { runBotTurn } from "~/server/agent/run-bot-turn";
import { activeStreamKey } from "~/server/channels/_utils/web-chat-keys";
import type { WebChatDeps } from "~/server/channels/web-chat-deps";
import { errorCode } from "~/server/clients/_utils/error-code";
import { log } from "~/server/clients/log";
import { staleRunMilliseconds } from "~/server/clients/turn-limits";

type BotTurn = Awaited<ReturnType<typeof runBotTurn>>;

/**
 * Streams a started turn to the browser and tees it into Redis under a fresh stream id, so a reload resumes it.
 * A started turn already holds its bot lock (which fails closed without Redis), so Redis trouble from here on
 * only costs resuming and stopping; the reply itself still streams and is saved by `runBotTurn`.
 */
export const streamWebTurn = async (
  deps: WebChatDeps,
  input: {
    threadId: string;
    history: UIMessage[];
    turn: BotTurn;
    endStopWatch: () => void;
  },
) => {
  const { store, streams } = deps;
  const { threadId, turn } = input;
  const key = activeStreamKey(threadId);
  const streamId = generateId();
  const warn = (what: string) => (error: unknown) =>
    log.warn(what, {
      threadId,
      errorCode: errorCode(error instanceof Error ? error : undefined),
    });
  const turnSaved = turn.finished.catch(
    warn("Web chat saw its turn fail to finish"),
  );

  // The turn's onClaimed already replaced any stale id from a turn that died with the setting-up marker.
  deps.waitUntil(turnSaved.finally(input.endStopWatch));

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: turn.stream,
      originalMessages: input.history,
      generateMessageId: () => turn.runId,
      onError: userMessageOf,
      onEnd: async () => {
        // Waits for the save, so a reload finds the reply either still streaming or stored.
        await turnSaved;
        await store
          .deleteIfEquals(key, streamId)
          .catch(warn("Web chat could not clear its stream in Redis"));
      },
    }),
    // The id is published only once the stream is registered, so a resume never looks for one that isn't there yet.
    consumeSseStream: async ({ stream }) => {
      await streams
        .createNewResumableStream(streamId, () => stream)
        .then(() => store.setWithExpiry(key, streamId, staleRunMilliseconds))
        .catch(warn("Web chat could not make its stream resumable"));
    },
  });
};

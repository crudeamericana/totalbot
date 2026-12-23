import "server-only";
import { markThreadRead } from "~/server/bots/mark-thread-read";
import { generateId, UI_MESSAGE_STREAM_HEADERS, type UIMessage } from "ai";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { userMessageOf } from "~/server/agent/_utils/user-message-of";
import { failureReplyResponse } from "~/server/channels/_utils/failure-reply-response";
import { findOwnedThread } from "~/server/channels/_utils/find-owned-thread";
import { loadThreadMessages } from "~/server/channels/_utils/load-thread-messages";
import { openWebThread } from "~/server/channels/_utils/open-web-thread";
import { resumeAfterSetup } from "~/server/channels/_utils/resume-after-setup";
import { saveFailureReply } from "~/server/channels/_utils/save-failure-reply";
import { saveUserMessage } from "~/server/channels/_utils/save-user-message";
import { streamWebTurn } from "~/server/channels/_utils/stream-web-turn";
import { watchForStop } from "~/server/channels/_utils/watch-for-stop";
import {
  activeStreamKey,
  settingUpStreamId,
  stopRequestKey,
} from "~/server/channels/_utils/web-chat-keys";
import {
  defaultWebChatDeps,
  type WebChatDeps,
} from "~/server/channels/web-chat-deps";
import { webChatErrorResponse } from "~/server/channels/web-chat-error-response";
import { errorCode } from "~/server/clients/_utils/error-code";
import { RedisUnavailableError } from "~/server/clients/errors";
import { log } from "~/server/clients/log";

// Long enough for the running turn to see it on a poll; the next turn to take the lock clears any left over.
const stopRequestTtlMilliseconds = 30_000;

// Setup (Composio tools, memory) normally takes under a second; a reload waits at most this long for it.
const settingUpTtlMilliseconds = 60_000;

/**
 * POST /api/chat: saves the user message to the caller's bot's thread (creating it on the first message),
 * runs the turn and streams it resumably. A turn that cannot start answers with its userMessage as the reply.
 */
export const startWebTurn = async (
  input: {
    ownerId: string;
    botId: string;
    threadId: string;
    message: UIMessage;
  },
  deps: WebChatDeps = defaultWebChatDeps(),
): Promise<Response> => {
  const { db } = deps;
  const saved = await openWebThread(db, input)
    .then(async () => {
      const message = await saveUserMessage(db, input);
      return {
        message,
        history: await loadThreadMessages(db, input.threadId),
      };
    })
    .catch((error: unknown) => ({ failure: error }));
  if ("failure" in saved) return webChatErrorResponse(saved.failure);

  const controller = new AbortController();
  const stopWatch: { end: () => void } = { end: () => undefined };
  const started: { runId?: string } = {};
  const turn = await runBotTurn(
    {
      botId: input.botId,
      messages: saved.history,
      source: { kind: "chat", threadId: input.threadId, channel: "web" },
      abortSignal: controller.signal,
      // Only the turn holding the lock touches the flag, so a busy second message never clears a Stop.
      onClaimed: async () => {
        await deps.store
          .delete(stopRequestKey(input.threadId))
          .catch(() => undefined);
        // Replaces a stale stream id from a turn that died, and lets a reload during setup show the reply coming.
        await deps.store
          .setWithExpiry(
            activeStreamKey(input.threadId),
            settingUpStreamId,
            settingUpTtlMilliseconds,
          )
          .catch(() => undefined);
        stopWatch.end = watchForStop(deps, input.threadId, controller);
      },
      onRunStarted: (runId) => {
        started.runId = runId;
      },
      // A Stop that lands after the last poll would otherwise sit in Redis until it expires.
      onReleasing: async () => {
        stopWatch.end();
        await deps.store
          .delete(stopRequestKey(input.threadId))
          .catch(() => undefined);
        // A turn that ended before its stream was registered leaves no reload waiting for it.
        await deps.store
          .deleteIfEquals(activeStreamKey(input.threadId), settingUpStreamId)
          .catch(() => undefined);
      },
    },
    deps.agent,
  ).catch((error: unknown) => ({ failure: error }));
  if ("failure" in turn) {
    stopWatch.end();
    const text = userMessageOf(turn.failure);
    const messageId = await saveFailureReply(db, {
      threadId: input.threadId,
      botId: input.botId,
      runId: started.runId,
      text,
    });
    return failureReplyResponse({ messageId, text });
  }
  return streamWebTurn(deps, {
    threadId: input.threadId,
    history: saved.history,
    turn,
    endStopWatch: () => stopWatch.end(),
  });
};

/**
 * GET /api/chat/[id]/stream: replays the thread's running turn from Redis, or 204 when none is running.
 * A turn still setting up answers at once and streams once it starts, so the page shows the reply is coming.
 */
export const resumeWebTurn = async (
  input: { ownerId: string; threadId: string },
  deps: WebChatDeps = defaultWebChatDeps(),
): Promise<Response> => {
  const owned = await findOwnedThread(deps.db, input).catch(
    (error: unknown) => ({ failure: error }),
  );
  if ("failure" in owned) return webChatErrorResponse(owned.failure);
  const stream = await deps.store
    .get(activeStreamKey(input.threadId))
    .then((streamId) => {
      if (streamId === settingUpStreamId)
        return resumeAfterSetup(deps, input.threadId);
      return streamId === null
        ? null
        : deps.streams.resumeExistingStream(streamId);
    })
    .catch((error: unknown) => {
      // The saved messages still show; only the live tail of the reply is lost.
      log.warn("Web chat could not resume a stream", {
        threadId: input.threadId,
        errorCode: errorCode(error instanceof Error ? error : undefined),
      });
      return null;
    });
  if (!stream) return new Response(null, { status: 204 });
  return new Response(stream.pipeThrough(new TextEncoderStream()), {
    headers: UI_MESSAGE_STREAM_HEADERS,
  });
};

/** Asks the thread's running turn to stop; a client abort alone is only a disconnect, since the stream is resumable. */
export const stopWebTurn = async (
  input: { ownerId: string; threadId: string },
  deps: Pick<WebChatDeps, "db" | "store"> = defaultWebChatDeps(),
) => {
  await findOwnedThread(deps.db, input);
  await deps.store
    .setWithExpiry(
      stopRequestKey(input.threadId),
      "stop",
      stopRequestTtlMilliseconds,
    )
    .catch(() => {
      throw new RedisUnavailableError();
    });
};

/** What the chat page renders: the caller's bot, its chat id (a fresh one before the first message) and history. */
export const loadWebChat = async (
  input: { ownerId: string; botId: string },
  deps: Pick<WebChatDeps, "db"> = defaultWebChatDeps(),
) => {
  const bot = await deps.db.bot.findFirst({
    where: { id: input.botId, ownerId: input.ownerId },
    select: {
      id: true,
      name: true,
      palette: true,
      shape: true,
      isMain: true,
      thread: { select: { id: true } },
    },
  });
  if (bot === null) return null;
  const threadId = bot.thread?.id ?? generateId();
  const saved =
    bot.thread === null ? [] : await loadThreadMessages(deps.db, threadId);
  const times = await deps.db.message.findMany({
    where: { id: { in: saved.map((message) => message.id) } },
    select: { id: true, createdAt: true },
  });
  const createdAtById = new Map(
    times.map((time) => [time.id, time.createdAt.toISOString()]),
  );
  const messages = saved.map((message) => ({
    ...message,
    metadata: { ...message.metadata, createdAt: createdAtById.get(message.id) },
  }));
  // Opening the chat reads it, so the rail drops its unread marker.
  if (bot.thread !== null)
    await markThreadRead(deps.db, { botId: bot.id, ownerId: input.ownerId });
  const { id, name, palette, shape, isMain } = bot;
  return {
    bot: { id, name, palette, shape, isMain },
    threadId,
    messages,
  };
};

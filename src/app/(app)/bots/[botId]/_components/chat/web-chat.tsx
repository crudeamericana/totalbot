"use client";

import { createTokenInputController } from "@ui-sdk/react/token-input";
import { useChat } from "@ai-sdk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { announce } from "@ui-sdk/core";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import {
  DefaultChatTransport,
  getToolOrDynamicToolName,
  isToolUIPart,
} from "ai";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";

import { ChatHeader } from "~/app/(app)/bots/[botId]/_components/chat/chat-header";
import { Composer } from "~/app/(app)/bots/[botId]/_components/chat/composer";
import { Thread } from "~/app/(app)/bots/[botId]/_components/chat/thread";
import { PanelTabs } from "~/app/(app)/bots/[botId]/_components/panel/panel-tabs";
import { SidePanel } from "~/app/(app)/bots/[botId]/_components/panel/side-panel";
import type {
  ChatBot,
  ChatMessage,
} from "~/app/(app)/bots/[botId]/_utils/chat-message";
import {
  reactionMilliseconds,
  replyReaction,
  type ReplyReaction,
} from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import { botMoods } from "~/app/(app)/_utils/bot-moods";
import { changingCall } from "~/app/(app)/bots/[botId]/_utils/update-soul-call";
import { useFinishConnect } from "~/app/_hooks/use-finish-connect";
import { messageMetadataSchema } from "~/server/agent/message-metadata.schema";
import { useTRPC } from "~/trpc/react";

/** A bot's web chat: the thread, a composer that sends and stops, and a reply that resumes after a reload. */
export function WebChat({
  bot: loadedBot,
  threadId,
  initialMessages,
  stoppedNote,
}: {
  bot: ChatBot;
  threadId: string;
  initialMessages: ChatMessage[];
  /** The note a stopped reply is saved with, shown under it until a reload loads the saved one. */
  stoppedNote: string;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const markRead = useMutation(trpc.bots.markRead.mutationOptions());
  // Here, not in the panel, which remounts once hydrated and would finish the connect twice.
  // The list's copy follows the bot as it is renamed or restyled mid-chat; the page's copy covers a list that failed.
  const bots = useQuery(trpc.bots.list.queryOptions());
  const bot = bots.data?.find(({ id }) => id === loadedBot.id) ?? loadedBot;
  // Only the new message goes up: the server owns the history. Resume uses the default `/api/chat/{id}/stream`.
  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatMessage>({
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: { id, botId: bot.id, message: messages.at(-1) },
        }),
      }),
  );
  const [stoppedReplies, setStoppedReplies] = useState<string[]>([]);
  const [stopRequested, setStopRequested] = useState(false);
  // Read when the stream ends, after the render that set it.
  const stopRequestedRef = useRef(false);
  const requestStop = (requested: boolean) => {
    stopRequestedRef.current = requested;
    setStopRequested(requested);
  };
  // The create form starts a new bot's milestone before it opens the chat, so it shows from the first frame.
  const reaction = useSyncExternalStore(
    botMoods.subscribe,
    () => botMoods.reaction(loadedBot.id),
    (): ReplyReaction => null,
  );
  // A new bot's chat holds only its first message, which it writes out as you arrive.
  const welcome = useSyncExternalStore(
    botMoods.subscribe,
    () => botMoods.isWelcome(loadedBot.id),
    () => false,
  );
  const [only] = initialMessages;
  const welcomeId =
    initialMessages.length === 1 && only?.role === "assistant" ? only.id : null;
  const typeOutId = welcome ? welcomeId : null;
  const [prompt] = useState(createTokenInputController);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  // Reply quotes the message above the field and puts you in it, ready to write.
  const reply = (text: string) => {
    setReplyTo(text);
    prompt.focus({ at: "end" });
  };
  // A reaction shows for its own length; a new reply replaces it and restarts the clock.
  const react = (next: Exclude<ReplyReaction, null>) =>
    botMoods.react(bot.id, next, reactionMilliseconds[next]);
  // Connecting an app is a milestone too: the bot celebrates along the Composio mark.
  useFinishConnect(`/bots/${loadedBot.id}`, () => react("milestone"));
  const chat = useChat<ChatMessage>({
    id: threadId,
    messages: initialMessages,
    messageMetadataSchema,
    // A chat with no thread yet has nothing to resume, and its id is not a conversation the server knows.
    resume: initialMessages.length > 0,
    transport,
    onFinish: ({ message, messages, isAbort, isError }) => {
      // The id of the last message on screen: the cut-short reply, or your message when it stopped during setup.
      if (stopRequestedRef.current || isAbort)
        setStoppedReplies((ids) => [...ids, message.id]);
      requestStop(false);
      botMoods.setThinking(bot.id, false);
      // A turn may have written memory or restyled the bot, so the panel and rail read again.
      // You saw the reply land, so it is read before the rail asks.
      void markRead
        .mutateAsync({ botId: bot.id })
        .catch(() => undefined)
        .finally(
          () =>
            void queryClient.invalidateQueries(trpc.bots.list.queryFilter()),
        );
      void queryClient.invalidateQueries(trpc.memory.pathFilter());
      void queryClient.invalidateQueries(trpc.routines.list.queryFilter());
      void queryClient.invalidateQueries(trpc.triggers.list.queryFilter());
      void queryClient.invalidateQueries(trpc.runs.list.queryFilter());
      const changedSoul = message.parts.some(
        (part) =>
          isToolUIPart(part) &&
          getToolOrDynamicToolName(part) === "update_soul" &&
          changingCall.safeParse(part).success,
      );
      const replied = !isAbort && !isError && message.role === "assistant";
      // Work earns a reaction: a milestone for the bot's first task, then happy for one or two tool
      // calls and a celebration for more. Plain talk gets none.
      const earlier = messages.filter((other) => other.id !== message.id);
      const earned = replied ? replyReaction(message, earlier) : null;
      if (earned !== null) react(earned);
      else if (changedSoul) react("happy");
      if (!replied) return;
      const text = message.parts
        .map((part) => (part.type === "text" ? part.text : ""))
        .join(" ")
        .trim();
      if (text !== "") announce(`${bot.name}: ${text}`);
    },
  });
  const stopTurn = useMutation(trpc.chat.stop.mutationOptions());
  const streaming = chat.status === "submitted" || chat.status === "streaming";
  // Busy until the stop request settles, so a next message never reaches the server before the Stop does.
  const busy = streaming || stopTurn.isPending;

  // Opening a bot's chat greets you, and closing it hands the rail back to the bot list. The ref follows
  // the chat's element onto the page and off it, and moves with it from one bot to the next.
  const botId = loadedBot.id;
  const enterChat = useCallback(() => {
    botMoods.greet(botId);
    return () => {
      // Leaving a bot mid-turn: the list now says it is working, so the rail keeps it thinking.
      if (botMoods.leave(botId))
        void queryClient.invalidateQueries(trpc.bots.list.queryFilter());
    };
  }, [botId, queryClient, trpc]);
  const typed = useCallback(() => botMoods.welcomed(botId), [botId]);

  // The server stops the turn and the stream ends on its own, so the reply shows exactly what was saved.
  // Stopping the client alone would only disconnect it; it is the fallback when the stop request fails.
  const stop = () => {
    if (!streaming || stopRequested) return;
    requestStop(true);
    stopTurn.mutate(
      { threadId },
      {
        onError: () => {
          void chat.stop();
        },
      },
    );
  };
  useShortcut("escape", stop, {
    allowInInput: true,
    when: () => streaming,
    description: "Stop the reply",
  });

  return (
    <SidePanel ref={enterChat} panel={<PanelTabs bot={bot} />}>
      <ChatHeader bot={bot} replying={streaming} />
      <Thread
        bot={bot}
        messages={chat.messages}
        status={chat.status}
        error={chat.error?.message ?? stopTurn.error?.data?.userMessage}
        stoppedReplies={stoppedReplies}
        stoppedNote={stoppedNote}
        reaction={streaming ? null : reaction}
        onReply={reply}
        typeOutId={typeOutId}
        onTyped={typed}
      />
      <Composer
        botName={bot.name}
        busy={busy}
        streaming={streaming}
        stopping={stopRequested}
        onSend={(text) => {
          chat.clearError();
          // The rail shows it thinking too until the reply is done.
          botMoods.setThinking(bot.id, true);
          void chat.sendMessage({
            text,
            metadata: { createdAt: new Date().toISOString() },
          });
        }}
        onStop={stop}
        prompt={prompt}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
      />
    </SidePanel>
  );
}

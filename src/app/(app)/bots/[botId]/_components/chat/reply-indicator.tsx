"use client";

import { motion as animated } from "motion/react";
import { useCallback, useState } from "react";

import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import type { ReplyReaction } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { motion } from "~/styles/motion";

// How long the avatar looks out before it turns into the thinking dots.
const lookMilliseconds = 700;

/**
 * The bot itself, standing where its reply will be while the reply is on its way: it arrives, thinks
 * as three dots, and while it uses a tool it is itself again with that step named beside it.
 */
export function ReplyIndicator({
  bot,
  status,
  reaction = null,
}: {
  bot: ChatBot;
  /** The step under way, such as a tool in use; without one the bot is thinking. */
  status: string | undefined;
  /** Once the reply is done: happy or celebrating about the work, in place of thinking. */
  reaction?: ReplyReaction;
}) {
  const [looked, setLooked] = useState(false);
  // The look starts as the indicator arrives on the page and is dropped if it leaves first.
  const arrive = useCallback(() => {
    const timer = setTimeout(() => setLooked(true), lookMilliseconds);
    return () => clearTimeout(timer);
  }, []);
  const thinking = status === undefined && looked && reaction === null;
  return (
    <animated.div
      role="status"
      aria-label={
        status ?? `${bot.name} is ${reaction ?? (looked ? "thinking" : "here")}`
      }
      // It grows in from its left edge and shrinks back out, while its row opens and closes with it,
      // so the chat never jumps by the avatar's height when it leaves.
      className="flex origin-left items-center gap-2.5"
      ref={arrive}
      initial={{ opacity: 0, scale: 0.6, height: 0 }}
      animate={{ opacity: 1, scale: 1, height: 56 }}
      exit={{ opacity: 0, scale: 0.6, height: 0 }}
      transition={{ duration: motion.slow, ease: motion.ease }}
    >
      <BotAvatar
        working={reaction === null}
        palette={bot.palette}
        shape={bot.shape}
        size={56}
        state={reaction ?? (thinking ? "thinking" : "idle")}
      />
      {status === undefined ? null : (
        <span aria-hidden className="status-shimmer text-body">
          {status}
        </span>
      )}
    </animated.div>
  );
}

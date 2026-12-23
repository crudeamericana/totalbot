import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import type { ReplyReaction } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";

/** A chat with nothing in it yet: the bot itself, waiting to be spoken to, or celebrating its arrival. */
export function EmptyThread({
  bot,
  reaction = null,
}: {
  bot: ChatBot;
  reaction?: ReplyReaction;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4">
      <BotAvatar
        palette={bot.palette}
        shape={bot.shape}
        size={96}
        state={reaction ?? "idle"}
      />
      <p className="text-heading text-ink">Say hello to {bot.name}</p>
    </div>
  );
}

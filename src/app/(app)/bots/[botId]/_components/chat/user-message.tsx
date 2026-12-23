import { MessageActions } from "~/app/(app)/bots/[botId]/_components/chat/message-actions";
import { RoutineLabel } from "~/app/(app)/bots/[botId]/_components/chat/routine-label";
import { TriggerLabel } from "~/app/(app)/bots/[botId]/_components/chat/trigger-label";
import type {
  ChatBot,
  ChatMessage,
} from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { splitQuote } from "~/app/(app)/bots/[botId]/_utils/reply-quote";
import { botPalette } from "~/styles/bot-palette";

/** What you sent, on the right, as you wrote it, in your bot's color; a reply shows what it answers above it. */
export function UserMessage({
  bot,
  message,
  onReply,
}: {
  bot: ChatBot;
  message: ChatMessage;
  /** Quote this message in the composer. */
  onReply?: (text: string) => void;
}) {
  const colors = botPalette[bot.palette ?? "teal"];
  const text = message.parts
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
  const routine = message.metadata?.routine;
  if (routine) return <RoutineLabel name={routine.name} />;
  const trigger = message.metadata?.trigger;
  if (trigger) return <TriggerLabel name={trigger.name} />;
  const { quote, body } = splitQuote(text);
  return (
    <div className="group/message flex flex-col items-end gap-2">
      <div
        className="relative flex max-w-[75%] flex-col gap-1 rounded-bubble px-4 py-2 text-body-lg break-words whitespace-pre-wrap"
        style={{ backgroundColor: colors.body, color: colors.ink }}
      >
        {quote === null ? null : (
          <p className="line-clamp-2 border-l-2 border-current pl-2 text-body opacity-70">
            <span className="sr-only">Replying to: </span>
            {quote}
          </p>
        )}
        <p>
          <span className="sr-only">You: </span>
          {body}
        </p>
      </div>
      {onReply === undefined ? null : (
        <MessageActions text={body} onReply={onReply} className="-my-1" />
      )}
    </div>
  );
}

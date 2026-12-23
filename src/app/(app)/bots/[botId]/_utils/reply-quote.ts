import type { ChatMessage } from "~/app/(app)/bots/[botId]/_utils/chat-message";

/** A quote longer than this is cut, so a reply to a long answer stays a reply and not a copy of it. */
const quoteLimit = 280;

/** A message's words as you would copy them: its text parts, without tool calls or reasoning. */
export const messageText = (message: ChatMessage) =>
  message.parts
    .map((part) => (part.type === "text" ? part.text.trim() : ""))
    .filter((text) => text !== "")
    .join("\n\n");

/** The quoted words as the composer shows them: one line, cut to the limit. */
export const quotePreview = (quote: string) => {
  const line = quote.replaceAll(/\s+/g, " ").trim();
  return line.length > quoteLimit ? `${line.slice(0, quoteLimit)}…` : line;
};

/** What a reply sends: the quote as a markdown block quote, a blank line, then what you wrote. */
export const withQuote = (quote: string, text: string) =>
  `> ${quotePreview(quote)}\n\n${text}`;

/** A sent message split back into the quote it answers (if it starts with one) and its own words. */
export const splitQuote = (text: string) => {
  const match = /^> (.*)\n\n([\s\S]*)$/.exec(text);
  const [, quote, body] = match ?? [];
  return quote === undefined || body === undefined
    ? { quote: null, body: text }
    : { quote, body };
};

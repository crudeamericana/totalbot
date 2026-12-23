import "server-only";
import type { UIMessage } from "ai";
import { messageMetadataSchema } from "~/server/agent/message-metadata.schema";

/** How many recent messages a turn sends the model; memory carries older context. A default to tune. */
export const modelInputMessageLimit = 50;

const withoutFailureNote = (message: UIMessage): UIMessage => {
  const metadata = messageMetadataSchema.safeParse(message.metadata);
  if (!metadata.success || metadata.data.failureNote !== true) return message;
  return { ...message, parts: message.parts.slice(0, -1) };
};

// A message sent while the bot was busy got no reply, so it sits right before the next one; the model gets them as one turn.
const withUserRunsMerged = (merged: UIMessage[], message: UIMessage) => {
  const previous = merged.at(-1);
  if (previous?.role !== "user" || message.role !== "user")
    return [...merged, message];
  return [
    ...merged.slice(0, -1),
    { ...previous, parts: [...previous.parts, ...message.parts] },
  ];
};

/**
 * The messages the model sees: failure notes removed, the last `modelInputMessageLimit`, starting at a user turn,
 * with back-to-back user messages merged.
 */
export const modelInputOf = (messages: UIMessage[]) => {
  const recent = messages
    .map(withoutFailureNote)
    .filter((message) => message.parts.length > 0)
    .slice(-modelInputMessageLimit);
  const firstUser = recent.findIndex((message) => message.role === "user");
  return firstUser === -1
    ? []
    : recent.slice(firstUser).reduce(withUserRunsMerged, []);
};

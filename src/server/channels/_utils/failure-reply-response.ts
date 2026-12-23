import "server-only";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";

/** A turn that could not start answers as a one-message reply, so the chat shows the sentence like any reply. */
export const failureReplyResponse = (input: {
  messageId: string;
  text: string;
}) => {
  const { messageId, text } = input;
  const id = "failure";
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        // Marked like the saved note, so the chat shows it the same way before and after a reload.
        writer.write({
          type: "start",
          messageId,
          messageMetadata: { failureNote: true },
        });
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
      },
    }),
  });
};

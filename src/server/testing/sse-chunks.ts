import "server-only";
import { z } from "zod";

const sseChunk = z.object({
  type: z.string(),
  delta: z.string().optional(),
  errorText: z.string().optional(),
  messageId: z.string().optional(),
});

/** The UI message chunks in an SSE body, as a `useChat` client reads them. */
export const chunksOf = (body: string) =>
  body
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => sseChunk.parse(JSON.parse(line.slice("data: ".length))));

/** The reply text a `useChat` client would show. */
export const replyText = async (response: Response) =>
  chunksOf(await response.text())
    .map((chunk) => (chunk.type === "text-delta" ? (chunk.delta ?? "") : ""))
    .join("");

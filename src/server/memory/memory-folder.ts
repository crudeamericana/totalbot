import "server-only";
import type { ScopedPath } from "@bettermemory/core";
import { encodeMemoryId } from "~/server/memory/_utils/encode-memory-id";
import { toScopedPath } from "~/server/memory/_utils/to-scoped-path";

/** The root folder of a bot's own memory (Better Memory's `user` scope) or its owner's (`group` scope), as a list prefix. */
export const memoryFolder = (input: {
  scope: "bot" | "owner";
  botId: string;
  ownerId: string;
}): ScopedPath =>
  toScopedPath(
    input.scope === "bot"
      ? `users/${encodeMemoryId(input.botId)}/`
      : `groups/${encodeMemoryId(input.ownerId)}/`,
  );

import "server-only";
import type { ScopedPath } from "@bettermemory/core";
import { memoryFolder } from "~/server/memory/memory-folder";
import { toScopedPath } from "~/server/memory/_utils/to-scoped-path";

/** Where Better Memory keeps `path` for a bot (`user` scope) or its owner (`group` scope). The caller validates `path`. */
export const memoryFilePath = (input: {
  scope: "bot" | "owner";
  botId: string;
  ownerId: string;
  path: string;
}): ScopedPath => toScopedPath(`${memoryFolder(input)}${input.path}`);

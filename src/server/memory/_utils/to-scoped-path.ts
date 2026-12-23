import "server-only";
import type { ScopedPath } from "@bettermemory/core";

const isScopedPath = (path: string): path is ScopedPath =>
  path.startsWith("users/") || path.startsWith("groups/");

/** Better Memory exports the `ScopedPath` brand with no constructor, so the brand is granted here, to paths built under a user or group root. */
export const toScopedPath = (path: string): ScopedPath => {
  if (!isScopedPath(path)) {
    throw new Error(`Not a memory path under a user or group root: ${path}`);
  }
  return path;
};

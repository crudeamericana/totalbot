import {
  chmodSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import type { Selection } from "../selection.ts";

const fixture = join(import.meta.dirname, "..", "__fixtures__", "template");

export const everyOption: Selection = {
  channels: ["slack", "telegram", "imessage"],
  memoryPreset: "openclaw",
};

export const minimal: Selection = {
  channels: [],
  memoryPreset: "hermes",
};

export const isRoot = process.getuid?.() === 0;
// chmod 0o555 stops neither root nor anyone on Windows, where it can't make a folder read-only.
export const cannotLockFolders = isRoot || process.platform === "win32";

export const read = (root: string, path: string) =>
  readFileSync(join(root, path), "utf8");

/** Every file under `root` with its contents, keyed by its path below `root`. */
export const snapshotTree = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => [path.slice(root.length), readFileSync(path, "utf8")]);

/** Returns a function that copies the fixture to a fresh temp folder, removed after each test. */
export function usePruneFixture(): (prefix?: string) => string {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      chmodSync(root, 0o755);
      rmSync(root, { recursive: true, force: true });
    }
  });
  return (prefix = "botstack-prune-") => {
    const root = mkdtempSync(join(tmpdir(), prefix));
    cpSync(fixture, root, { recursive: true });
    roots.push(root);
    return root;
  };
}

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const filesOf = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length))
    .sort();

/** True when both folders hold the same files with the same bytes. */
export function folderMatches(left: string, right: string): boolean {
  if (!existsSync(left) || !existsSync(right)) return false;
  const leftFiles = filesOf(left);
  const rightFiles = filesOf(right);
  return (
    leftFiles.length === rightFiles.length &&
    leftFiles.every(
      (file, at) =>
        file === rightFiles[at] &&
        readFileSync(join(left, file)).equals(readFileSync(join(right, file))),
    )
  );
}

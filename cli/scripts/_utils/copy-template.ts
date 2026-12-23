import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, sep } from "node:path";

// Relative to the template root, so a folder that shares a name deeper down is still copied.
// `next-env.d.ts` imports `.next/types`, so it goes with `.next`; `next build` writes both again.
// The avatar package's `dist` is gitignored, so a downloaded template has none: install builds it.
const skippedRootPaths = new Set([
  join("packages", "open-bot-avatar", "dist"),
  ".next",
  "next-env.d.ts",
  ".git",
  "tsconfig.tsbuildinfo",
  join("src", "generated"),
]);

/** Copies the repo without installs, build output, git history or local secrets (`.env*` except `.env.example`). */
export function copyTemplate(repoRoot: string): string {
  const destination = mkdtempSync(join(tmpdir(), "botstack-pruned-"));
  cpSync(repoRoot, destination, {
    recursive: true,
    filter: (source) => {
      const pathInRepo = relative(repoRoot, source);
      if (skippedRootPaths.has(pathInRepo)) return false;
      if (pathInRepo.split(sep).includes("node_modules")) return false;
      const name = basename(source);
      return !name.startsWith(".env") || name === ".env.example";
    },
  });
  return destination;
}

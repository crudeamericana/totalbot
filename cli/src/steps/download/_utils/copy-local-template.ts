import { cpSync, mkdirSync } from "node:fs";
import { basename, relative, sep } from "node:path";

const skippedRootPaths = new Set([".next", ".git", ".botstack"]);

/** Copies a checkout without installs, build output, git history, setup state or local secrets (`.env*` except `.env.example`). */
export function copyLocalTemplate(source: string, dir: string): void {
  mkdirSync(dir, { recursive: true });
  cpSync(source, dir, {
    recursive: true,
    filter: (path) => {
      const pathInSource = relative(source, path);
      if (skippedRootPaths.has(pathInSource)) return false;
      if (pathInSource.split(sep).includes("node_modules")) return false;
      const name = basename(path);
      return !name.startsWith(".env") || name === ".env.example";
    },
  });
}

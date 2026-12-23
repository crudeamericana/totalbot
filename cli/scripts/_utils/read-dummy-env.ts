import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The pruned app's own `.env.example` values, so the build checks that file and `src/env.ts` agree. */
export function readDummyEnv(rootDir: string): Record<string, string> {
  const lines = readFileSync(join(rootDir, ".env.example"), "utf8").split("\n");
  const entries = lines.flatMap((line) => {
    const match = /^([A-Z][A-Z0-9_]*)="(.*)"$/.exec(line);
    return match?.[1] !== undefined && match[2] !== undefined
      ? [[match[1], match[2]] as const]
      : [];
  });
  return Object.fromEntries(entries);
}

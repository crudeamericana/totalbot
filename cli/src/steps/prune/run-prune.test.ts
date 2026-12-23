import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { minimal, usePruneFixture } from "../../prune/_utils/prune-fixture.ts";
import { runPrune } from "./run-prune.ts";

const copyFixture = usePruneFixture();

describe.skipIf(process.env.CI_OFFLINE !== undefined)(
  "runPrune (runs a real pnpm install, needs the network)",
  () => {
    it("leaves a lockfile with no channel adapter entries when no channel is picked", async () => {
      const root = copyFixture();

      const report = await runPrune(root, minimal);

      expect(report.removedPackages).toContain("@chat-adapter/slack");
      expect(report.removedPackages).toContain("@chat-adapter/telegram");
      expect(existsSync(join(root, "cli"))).toBe(false);
      const lockfile = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");
      expect(lockfile).not.toContain("@chat-adapter/");
      expect(lockfile).toContain("zod@4.6.7");
    }, 240_000);
  },
);

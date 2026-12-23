import { SetupError } from "../../errors.ts";
import { prune, type PruneReport } from "../../prune/prune.ts";
import type { Selection } from "../../prune/selection.ts";
import { runLocalBin } from "../../run-local-bin.ts";

/** Prunes the template at `dir` for `selection`, then reinstalls so the lockfile drops what was removed. */
export async function runPrune(
  dir: string,
  selection: Selection,
): Promise<PruneReport> {
  const report = await prune(dir, selection);
  const install = await runLocalBin(
    "pnpm",
    ["install", "--no-frozen-lockfile"],
    {
      cwd: dir,
    },
  );
  if (install.code !== 0) {
    throw new SetupError({
      step: "prune",
      userMessage: "Couldn't install the app's packages",
      why: `pnpm install ended with code ${install.code}, usually because the npm registry could not be reached.`,
      fix: "Check your internet connection. Run it with --verbose to see the install output.",
      cause: new Error(install.output.slice(-2000)),
    });
  }
  return report;
}

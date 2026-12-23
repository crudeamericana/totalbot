import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { botstackIssuesUrl, SetupError } from "../errors.ts";
import { fileSystemError } from "./_utils/file-system-error.ts";
import { planPrune } from "./_utils/plan-prune.ts";
import { selectionSchema, type Selection } from "./selection.ts";

export type PruneReport = {
  removedModules: string[];
  removedPackages: string[];
  removedEnv: string[];
};

/**
 * Removes the modules `selection` leaves out of the template at `rootDir`, then deletes `cli/`.
 * Safe to run again after a failure: a second run with the same selection changes nothing more.
 */
export async function prune(
  rootDir: string,
  selection: Selection,
): Promise<PruneReport> {
  const parsedSelection = selectionSchema.safeParse(selection);
  if (!parsedSelection.success) {
    throw new SetupError({
      step: "prune",
      userMessage: "Couldn't remove the options you didn't pick.",
      why: "The options handed to this step aren't valid, for example a channel picked twice.",
      fix: `This is a bug in create-botstack. Report it at ${botstackIssuesUrl}`,
      cause: parsedSelection.error,
    });
  }
  try {
    const plan = planPrune(rootDir, parsedSelection.data);
    // Writes go first: a rerun after a partial failure can still read the module.json of every module left to remove.
    for (const [path, source] of plan.writes) {
      // Write then rename, so a crash never leaves a half-written file.
      const temporaryPath = join(rootDir, `${path}.tmp`);
      await writeFile(temporaryPath, source);
      try {
        await rename(temporaryPath, join(rootDir, path));
      } catch (caught) {
        await rm(temporaryPath, { force: true });
        throw caught;
      }
    }
    for (const path of plan.deletes) {
      await rm(join(rootDir, path), { recursive: true, force: true });
    }
    return plan.report;
  } catch (caught) {
    if (caught instanceof SetupError || !(caught instanceof Error))
      throw caught;
    throw fileSystemError(rootDir, caught) ?? caught;
  }
}

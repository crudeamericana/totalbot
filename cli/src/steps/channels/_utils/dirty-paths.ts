import { SetupError } from "../../../errors.ts";
import { runGit } from "../../github/_utils/run-git.ts";

/** The paths among `paths` that have uncommitted changes (modified, staged or untracked). */
export async function dirtyPaths(
  dir: string,
  paths: string[],
): Promise<string[]> {
  if (paths.length === 0) return [];
  const status = await runGit(["status", "--porcelain", "--", ...paths], {
    cwd: dir,
  });
  if (status.code !== 0)
    throw new SetupError({
      step: "channels",
      userMessage: "Couldn't check the bot's files for unsaved changes",
      why: status.output.trim().slice(-500) || "git reported an error.",
      fix: "Check that git works in a terminal and that the bot's folder is a git repository.",
    });
  return status.output
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.slice(3));
}

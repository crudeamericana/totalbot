import { SetupError } from "../../errors.ts";

/** A template JSON file doesn't parse; the template's own files are tested, so a cut-off download is the likely cause. */
export function truncatedTemplateFileError(
  rootDir: string,
  relativePath: string,
  cause: Error | undefined,
): SetupError {
  return new SetupError({
    step: "prune",
    userMessage: "Couldn't remove the options you didn't pick.",
    why: `${relativePath} in the downloaded template isn't valid JSON, so the download may have stopped part-way.`,
    fix: `Delete the folder ${rootDir} so the template is downloaded again.`,
    cause,
  });
}

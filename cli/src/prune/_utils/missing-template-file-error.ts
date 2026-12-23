import { SetupError } from "../../errors.ts";

/** A file the template always ships is not on disk, so the download is incomplete. */
export function missingTemplateFileError(
  rootDir: string,
  relativePath: string,
): SetupError {
  return new SetupError({
    step: "prune",
    userMessage: "Couldn't remove the options you didn't pick.",
    why: `The downloaded template is incomplete: ${relativePath} is missing.`,
    fix: `Delete the folder ${rootDir} so the template is downloaded again.`,
  });
}

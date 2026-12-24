import { botstackIssuesUrl, SetupError } from "../../errors.ts";

/** The template is on disk but wrong (bad module.json, broken markers), so downloading again won't help. */
export function templateBugError(problem: string, cause?: Error): SetupError {
  return new SetupError({
    step: "prune",
    userMessage: "Couldn't remove the options you didn't pick.",
    why: `The Totalbot template is broken: ${problem}.`,
    fix: `This is a bug in the Totalbot template. Report it at ${botstackIssuesUrl}`,
    cause,
  });
}

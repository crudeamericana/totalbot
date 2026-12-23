import { existsSync, readdirSync } from "node:fs";
import type { PreflightProblem } from "../preflight-problem.ts";

/** A directory that holds our own setup state is a resume, not a clash; one holding only `.botstack` (an earlier attempt's logs) counts as empty. */
export function checkTargetDir(
  dir: string,
  hasSetupState: boolean,
): PreflightProblem | undefined {
  if (hasSetupState) return undefined;
  const entries = (existsSync(dir) ? readdirSync(dir) : []).filter(
    (entry) => entry !== ".botstack",
  );
  if (entries.length === 0) return undefined;
  return {
    what: `The folder ${dir} is not empty`,
    fix: "Pick an empty folder or a new project name.",
  };
}

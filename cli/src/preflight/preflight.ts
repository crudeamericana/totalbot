import { loadSetupState } from "../state/setup-state.ts";
import { checkGitPresent } from "./checks/git-present.ts";
import { checkNetworkReach } from "./checks/network-reach.ts";
import { checkNodeVersion } from "./checks/node-version.ts";
import { checkTargetDir } from "./checks/target-dir.ts";
import type { PreflightProblem } from "./preflight-problem.ts";

export type { PreflightProblem } from "./preflight-problem.ts";

/** Runs every check of this machine and returns all problems together. Name checks need a sign-in, so the signIn step runs them. */
export async function runPreflight(input: {
  dir: string;
}): Promise<PreflightProblem[]> {
  const state = await loadSetupState(input.dir, "preflight");
  return [
    checkNodeVersion(),
    checkGitPresent(),
    checkTargetDir(input.dir, state !== undefined),
    ...(await checkNetworkReach()),
  ].filter((p) => p !== undefined);
}

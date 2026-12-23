import { spawnSync } from "node:child_process";
import type { PreflightProblem } from "../preflight-problem.ts";

const installFixes: Partial<Record<NodeJS.Platform, string>> = {
  darwin: "Run `xcode-select --install` (or `brew install git`).",
  linux: "Install git with your package manager, e.g. `sudo apt install git`.",
  win32: "Install git from https://git-scm.com/download/win.",
};

export function checkGitPresent(): PreflightProblem | undefined {
  const result = spawnSync("git", ["--version"]);
  if (result.error === undefined && result.status === 0) return undefined;
  return {
    what: "git is not installed",
    fix:
      installFixes[process.platform] ?? "Install git from https://git-scm.com.",
  };
}

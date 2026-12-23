import { cliPackageJson } from "../../cli-package-json.ts";
import type { PreflightProblem } from "../preflight-problem.ts";

function parts(version: string): number[] {
  return version
    .replace(/^[^\d]*/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

export function checkNodeVersion(): PreflightProblem | undefined {
  const floor = cliPackageJson.engines.node.replace(/^>=/, "");
  const have = parts(process.versions.node);
  const need = parts(floor);
  const difference =
    need.map((n, i) => (have[i] ?? 0) - n).find((d) => d !== 0) ?? 0;
  if (difference >= 0) return undefined;
  return {
    what: `Node ${process.versions.node} is too old; this setup needs Node ${floor} or newer`,
    fix: `Install Node ${floor} or newer from https://nodejs.org.`,
  };
}

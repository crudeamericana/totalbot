import { execFile } from "node:child_process";
import { env as inheritedEnvironment } from "node:process";

export type StepResult = { ok: true } | { ok: false; tail: string };

const tailLineCount = 40;

// What pnpm, Node and the OS need to run; nothing else is inherited, so a developer's own secrets can't mask a missing value.
const inheritedNames = [
  "PATH",
  "HOME",
  "TMPDIR",
  "LANG",
  "CI",
  "PNPM_HOME",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "COREPACK_HOME",
  "NPM_CONFIG_CACHE",
  "NPM_CONFIG_USERCONFIG",
];

export function runStep(
  rootDir: string,
  environment: Record<string, string>,
  command: readonly string[],
): Promise<StepResult> {
  // Next's types make NODE_ENV required; "development" keeps pnpm installing devDependencies.
  const nodeEnvironment =
    environment.NODE_ENV === "production"
      ? ("production" as const)
      : ("development" as const);
  const minimalEnvironment = {
    ...Object.fromEntries(
      inheritedNames.flatMap((name) => {
        const value = inheritedEnvironment[name];
        return value === undefined ? [] : [[name, value]];
      }),
    ),
    ...environment,
    NODE_ENV: nodeEnvironment,
  };
  const [file = "", ...args] = command;
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { cwd: rootDir, env: minimalEnvironment, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return resolve({ ok: true });
        const tail = `${stdout}\n${stderr}`
          .split("\n")
          .filter((line) => line.trim() !== "")
          .slice(-tailLineCount)
          .join("\n");
        resolve({ ok: false, tail });
      },
    );
  });
}

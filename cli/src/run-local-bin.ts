import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// pnpm comes from this package's pinned dependency; prisma from the generated app's own install.
const entries = {
  pnpm: (_cwd: string) =>
    fileURLToPath(import.meta.resolve("pnpm/bin/pnpm.mjs")),
  prisma: (cwd: string) =>
    join(
      dirname(
        createRequire(join(cwd, "noop.js")).resolve("prisma/package.json"),
      ),
      "build",
      "index.js",
    ),
};

function resolveEntry(
  name: keyof typeof entries,
  cwd: string,
): { entry: string } | { failure: string } {
  try {
    return { entry: entries[name](cwd) };
  } catch (caught) {
    return {
      failure: caught instanceof Error ? caught.message : String(caught),
    };
  }
}

// spawn skips undefined values, so this removes every inherited variable while keeping the ProcessEnv type.
function blankedEnv(env: NodeJS.ProcessEnv) {
  return Object.fromEntries(Object.keys(env).map((key) => [key, undefined]));
}

/** Runs a pinned local package through the node that runs this CLI, never a bare global command. Resolves with the exit code and merged output; a missing package or failed spawn is code 1. The caller's env is inherited unless `inheritEnv` is false. */
export function runLocalBin(
  name: keyof typeof entries,
  args: string[],
  options: {
    cwd: string;
    env?: Record<string, string | undefined>;
    inheritEnv?: boolean;
  },
): Promise<{ code: number; output: string }> {
  const resolved = resolveEntry(name, options.cwd);
  if ("failure" in resolved)
    return Promise.resolve({ code: 1, output: resolved.failure });
  return new Promise((resolve) => {
    const chunks: string[] = [];
    const child = spawn(process.execPath, [resolved.entry, ...args], {
      cwd: options.cwd,
      env: {
        ...process.env,
        ...(options.inheritEnv === false ? blankedEnv(process.env) : undefined),
        ...options.env,
      },
    });
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk.toString()));
    child.on("error", (error) => resolve({ code: 1, output: error.message }));
    child.on("close", (code) =>
      resolve({ code: code ?? 1, output: chunks.join("") }),
    );
  });
}

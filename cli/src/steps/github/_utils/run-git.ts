import { spawn } from "node:child_process";

/** Runs `git` with an argv array (no shell). Resolves with the exit code and merged output; a failed spawn is code 127. */
export function runGit(
  args: string[],
  options: { cwd: string; env?: Record<string, string> },
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const chunks: string[] = [];
    const child = spawn("git", args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
    });
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk.toString()));
    child.on("error", (error) => resolve({ code: 127, output: error.message }));
    child.on("close", (code) =>
      resolve({ code: code ?? 1, output: chunks.join("") }),
    );
  });
}

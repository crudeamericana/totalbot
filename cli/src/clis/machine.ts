import { spawn } from "node:child_process";
import { statSync } from "node:fs";

export type Platform = "darwin" | "win32" | "linux" | "other";

export type CommandResult = { code: number; stdout: Buffer; stderr: string };

export type RunOptions = {
  cwd?: string;
  env?: Record<string, string | undefined>;
  /** Written to the command's stdin, so secrets never go on its command line. */
  stdin?: string;
  /** Hands the terminal to the command (sign-ins, installs); stdout and stderr are then not captured. */
  interactive?: boolean;
  timeoutMs?: number;
};

/** What the CLI steps need from the computer, so tests can stand in a fake one. */
export type Machine = {
  platform: Platform;
  env: Record<string, string | undefined>;
  run(
    command: string,
    args: string[],
    options?: RunOptions,
  ): Promise<CommandResult>;
  isFile(path: string): boolean;
  /** True when a person is at a terminal (stdin is a TTY), so setup can wait on something they do elsewhere. */
  isTerminal?: boolean;
};

const platforms = ["darwin", "win32", "linux"] as const;

/** Runs a command without a shell. A command that can't start is code 127, one past its timeout is code 124. */
function run(
  command: string,
  args: string[],
  options: RunOptions = {},
): Promise<CommandResult> {
  return new Promise((resolve) => {
    const stdout: Buffer[] = [];
    const stderr: string[] = [];
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: options.interactive ? "inherit" : "pipe",
      windowsHide: !options.interactive,
    });
    const state = { timedOut: false };
    const timer =
      options.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            state.timedOut = true;
            child.kill();
            stderr.push(`timed out after ${options.timeoutMs} ms`);
          }, options.timeoutMs);
    child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk.toString()));
    if (options.stdin !== undefined) child.stdin?.end(options.stdin);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 127, stdout: Buffer.alloc(0), stderr: error.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        code: state.timedOut ? 124 : (code ?? 1),
        stdout: Buffer.concat(stdout),
        stderr: stderr.join(""),
      });
    });
  });
}

export const realMachine: Machine = {
  platform: platforms.find((known) => known === process.platform) ?? "other",
  env: process.env,
  run,
  isTerminal: process.stdin.isTTY === true,
  isFile: (path) => {
    try {
      return statSync(path).isFile();
    } catch {
      return false;
    }
  },
};

import { botstackIssuesUrl, type SetupError } from "../errors.ts";
import { HttpStatusError } from "../http/errors.ts";
import { nextCommandLine } from "./next-command-line.ts";
import { redact } from "./redact.ts";

type FormatOptions = {
  verbose: boolean;
  logPath: string;
  resumable: boolean;
  dir?: string;
  secrets?: readonly string[];
};

const causeLines = (
  cause: unknown,
  seen: readonly unknown[] = [],
): string[] => {
  if (cause === undefined || cause === null || seen.includes(cause)) return [];
  const visited = [...seen, cause];
  if (cause instanceof Error) {
    return [
      `  Cause: ${cause.stack ?? cause.message}`,
      ...(cause instanceof HttpStatusError
        ? [`  Response: ${cause.body.slice(0, 2000)}`]
        : []),
      ...causeLines(cause.cause, visited),
    ];
  }
  return [`  Cause: ${String(cause)}`];
};

const thenLine = (next: "resume" | "create", dir: string | undefined) =>
  `  Then run: ${nextCommandLine(next, dir)}`;

/** Prints a SetupError as `✖` / `Why:` / `Fix:` / `Then run:` plus the log path; the cause chain only with `--verbose`. `Then run:` is resume only when there is a setup to resume. */
export function formatSetupError(
  error: SetupError,
  options: FormatOptions,
): string {
  const lines = [
    `✖ ${error.userMessage}`,
    `  Why: ${error.why}`,
    `  Fix: ${error.fix}`,
    thenLine(
      error.nextCommand ?? (options.resumable ? "resume" : "create"),
      options.dir,
    ),
    `  Log: ${options.logPath}`,
  ];
  if (options.verbose) lines.push(...causeLines(error.cause));
  return redact(lines.join("\n"), options.secrets ?? []);
}

/** Gives a non-SetupError the same four-line shape, so a bug never shows a bare stack trace. */
export function formatUnexpectedError(
  error: Error,
  options: FormatOptions,
): string {
  const lines = [
    "✖ Totalbot installer hit a bug",
    `  Why: An unexpected ${error.name} stopped the setup.`,
    `  Fix: Report it at ${botstackIssuesUrl} and attach the log at ${options.logPath}.`,
    thenLine(options.resumable ? "resume" : "create", options.dir),
    `  Log: ${options.logPath}`,
  ];
  if (options.verbose) lines.push(...causeLines(error));
  return redact(lines.join("\n"), options.secrets ?? []);
}

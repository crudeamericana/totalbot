import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Env } from "./answers/_utils/raw-answers.ts";
import { clackPrompt } from "./answers/clack-prompt.ts";
import { parseArgs } from "./answers/parse-args.ts";
import type { PromptFn } from "./answers/prompt-fn.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { SetupError } from "./errors.ts";
import {
  formatSetupError,
  formatUnexpectedError,
} from "./output/format-setup-error.ts";
import { nextCommandLine } from "./output/next-command-line.ts";
import {
  NothingToResumeError,
  StoppedForTestError,
} from "./run-setup.errors.ts";
import { runSetup } from "./run-setup.ts";
import type { SetupContext, StepTable } from "./setup-context.ts";
import { usage } from "./usage.ts";

/** The whole command: returns the exit code and prints everything itself. Nothing escapes as a stack trace unless `--verbose`. */
export async function main(
  argv: string[],
  deps: {
    env?: Env;
    prompt?: PromptFn;
    steps?: StepTable;
    interrupt?: AbortSignal;
    io?: { out(line: string): void; err(line: string): void };
  } = {},
): Promise<number> {
  const out =
    deps.io?.out ?? ((line: string) => process.stdout.write(`${line}\n`));
  const err = deps.io?.err ?? ((line: string) => console.error(line));
  if (argv.includes("--help") || argv.includes("-h")) {
    out(usage);
    return 0;
  }

  const seen: { verbose: boolean; ctx?: SetupContext } = {
    verbose: argv.includes("--verbose"),
  };
  const resumable = () =>
    seen.ctx?.dir !== undefined &&
    existsSync(join(seen.ctx.dir, ".botstack", "setup.json"));
  const dirFlag = () =>
    seen.ctx?.args.dir === undefined ? undefined : seen.ctx.dir;
  const interrupted = new Promise<"interrupted">((resolve) => {
    if (deps.interrupt?.aborted) resolve("interrupted");
    deps.interrupt?.addEventListener("abort", () => resolve("interrupted"), {
      once: true,
    });
  });

  try {
    const args = parseArgs(argv);
    seen.verbose = args.verbose;
    const run = runSetup({
      args,
      env: deps.env ?? process.env,
      prompt: deps.prompt ?? (args.yes ? yesPrompt : clackPrompt),
      steps: deps.steps,
      out,
      onContext: (ctx) => {
        seen.ctx = ctx;
      },
    });
    run.catch(() => undefined);
    const outcome = await Promise.race([run, interrupted]);
    if (outcome === "interrupted") {
      err(
        `Stopped. Then run: ${nextCommandLine(resumable() ? "resume" : "create", dirFlag())}`,
      );
      return 130;
    }
    return 0;
  } catch (caught) {
    if (caught instanceof StoppedForTestError) {
      err(caught.message);
      return 3;
    }
    if (caught instanceof NothingToResumeError) {
      err(
        `There is nothing to resume in ${caught.dir}: it has no .botstack/setup.json.\nTo start a new setup, run: python setup.py\nTo continue one elsewhere, run from the downloaded Totalbot folder with --dir <path>.`,
      );
      return 1;
    }
    const log = seen.ctx?.log;
    const options = {
      verbose: seen.verbose,
      logPath: log?.path ?? "no log was written yet",
      resumable: resumable(),
      dir: dirFlag(),
      secrets: log?.secrets ?? [],
    };
    const format = (verbose: boolean) =>
      caught instanceof SetupError
        ? formatSetupError(caught, { ...options, verbose })
        : formatUnexpectedError(
            caught instanceof Error ? caught : new Error(String(caught)),
            { ...options, verbose },
          );
    err(format(options.verbose));
    log?.write(format(true));
    return 1;
  }
}

import { SetupError } from "../errors.ts";

export type CliArgs = {
  command?: "create" | "resume" | "continue";
  answersFile?: string;
  yes: boolean;
  verbose: boolean;
  template?: string;
  dir?: string;
};

const valueFlags: Record<string, "answersFile" | "template" | "dir"> = {
  "--answers": "answersFile",
  "--template": "template",
  "--dir": "dir",
};

function usageError(userMessage: string): SetupError {
  return new SetupError({
    step: "answers",
    userMessage,
    why: "The command line has something create-botstack doesn't understand.",
    fix: "Use python setup.py for the guided installer, or pnpm --filter create-botstack exec node bin/create-botstack.ts --help for advanced installer options.",
  });
}

function apply(args: CliArgs, rest: string[]): CliArgs {
  const [token, ...after] = rest;
  if (token === undefined) return args;
  if (token === "create" || token === "resume")
    return apply({ ...args, command: token }, after);
  if (token === "--yes" || token === "-y")
    return apply({ ...args, yes: true }, after);
  if (token === "--verbose") return apply({ ...args, verbose: true }, after);
  if (!token.startsWith("-")) throw usageError(`Unknown command ${token}`);

  const [flag = token, inline] = token.split(/=(.*)/s);
  const field = valueFlags[flag];
  if (field === undefined) throw usageError(`Unknown option ${flag}`);
  const value = inline ?? after[0];
  if (value === undefined || value === "")
    throw usageError(`${flag} needs a value`);
  return apply(
    { ...args, [field]: value },
    inline === undefined ? after.slice(1) : after,
  );
}

export function parseArgs(argv: string[]): CliArgs {
  return apply({ yes: false, verbose: false }, argv);
}

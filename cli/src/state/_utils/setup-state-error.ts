import { botstackIssuesUrl, SetupError, type SetupStep } from "../../errors.ts";

export const setupStatePath = (dir: string) => `${dir}/.botstack/setup.json`;

export function corruptStateError(
  dir: string,
  step: SetupStep,
  cause?: Error,
): SetupError {
  return new SetupError({
    step,
    userMessage: "Couldn't read your saved setup progress.",
    why: `${setupStatePath(dir)} isn't in the format this version of create-botstack expects.`,
    fix: `Restore ${setupStatePath(dir)} from a backup, or delete it and start a new setup with a different project name: Totalbot never reuses a repository or project it has no record of.`,
    nextCommand: "create",
    cause,
  });
}

export function missingStateError(step: SetupStep): SetupError {
  return new SetupError({
    step,
    userMessage: "Couldn't save your setup progress.",
    why: "There is no saved setup yet, so there is nowhere to record this.",
    fix: `This is a bug in create-botstack. Report it at ${botstackIssuesUrl}`,
  });
}

export function secretInStateError(fieldName: string): SetupError {
  return new SetupError({
    step: "answers",
    userMessage: "Couldn't save your answers.",
    why: `The answers include a secret-looking field, "${fieldName}", and secrets are never written to disk.`,
    fix: `This is a bug in create-botstack. Report it at ${botstackIssuesUrl}`,
  });
}

export function unreadableStateError(
  dir: string,
  step: SetupStep,
  cause: Error,
): SetupError {
  const code = "code" in cause ? String(cause.code) : cause.name;
  return new SetupError({
    step,
    userMessage: `Couldn't read ${setupStatePath(dir)}.`,
    why: `The file can't be read (${code}).`,
    fix: "Check the folder's permissions.",
    cause,
  });
}

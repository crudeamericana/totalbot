import { SetupError } from "../../errors.ts";

/** `reason` is a schema message, which never contains the offending value. */
export function invalidAnswerError(
  where: string,
  reason: string,
  fix: string,
): SetupError {
  return new SetupError({
    step: "answers",
    userMessage: `${where} is not valid`,
    why: `${where}: ${reason}.`,
    fix,
  });
}

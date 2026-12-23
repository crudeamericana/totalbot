import { invalidAnswerError } from "./invalid-answer-error.ts";
import {
  answerEnvNames,
  rawAnswersSchema,
  type RawAnswers,
} from "./raw-answers.ts";

/** Validates one source's answers; errors name the source's own label for the field, never its value. */
export function validateRawAnswers(
  value: object,
  source: "env" | "file",
): RawAnswers {
  const result = rawAnswersSchema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = String(issue?.path[0] ?? "answers");
  const envName = Object.entries(answerEnvNames).find(
    ([name]) => name === field,
  )?.[1];
  const where =
    source === "env" && envName !== undefined
      ? envName
      : `"${field}" in the answers file`;
  const fix =
    source === "env"
      ? `Set ${where} to a valid value, or unset it.`
      : `Fix "${field}" in the answers file.`;
  throw invalidAnswerError(where, issue?.message ?? "invalid value", fix);
}

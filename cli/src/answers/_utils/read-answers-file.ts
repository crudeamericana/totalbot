import { readFile } from "node:fs/promises";
import { SetupError } from "../../errors.ts";
import { findSecretField } from "../../state/_utils/find-secret-field.ts";
import { invalidAnswerError } from "./invalid-answer-error.ts";
import {
  answerEnvNames,
  rawAnswersSchema,
  type RawAnswers,
} from "./raw-answers.ts";
import { validateRawAnswers } from "./validate-raw-answers.ts";

function fileError(userMessage: string, why: string, fix: string): SetupError {
  return new SetupError({ step: "answers", userMessage, why, fix });
}

/** Reads an --answers file. Secrets and store URLs are refused by field name; no file content appears in errors. */
export async function readAnswersFile(path: string): Promise<RawAnswers> {
  const text = await readFile(path, "utf8").catch((cause: unknown) => {
    throw new SetupError({
      step: "answers",
      userMessage: `Couldn't read the answers file ${path}`,
      why: "The file is missing or unreadable.",
      fix: "Check the path passed to --answers.",
      cause: cause instanceof Error ? cause : undefined,
    });
  });
  const parsed: unknown = (() => {
    try {
      return JSON.parse(text);
    } catch {
      throw fileError(
        `The answers file ${path} isn't valid JSON`,
        "It couldn't be parsed.",
        "Fix the JSON syntax in the answers file.",
      );
    }
  })();
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw fileError(
      `The answers file ${path} must hold one JSON object`,
      "Its top level is not an object.",
      "Wrap the answers in { }.",
    );
  }
  const secret = findSecretField(parsed);
  if (secret !== undefined) {
    throw fileError(
      `The answers file has a field that looks like a secret: ${secret}`,
      "Answers files are saved and shared, so they must not hold keys, tokens, secrets or passwords.",
      `Remove "${secret}" from the file and pass it as an environment variable instead.`,
    );
  }
  const known = new Set(Object.keys(rawAnswersSchema.shape));
  const unknown = Object.keys(parsed).find((name) => !known.has(name));
  if (unknown !== undefined) {
    throw fileError(
      `The answers file has an unknown field: ${unknown}`,
      "Only projectName, defaultModel, channels, memory, githubOwner, githubRepo, database and redis are accepted.",
      `Remove "${unknown}" from the file.`,
    );
  }
  const urlStore = Object.entries(parsed).find(
    ([name, value]) =>
      (name === "database" || name === "redis") && value !== "marketplace",
  )?.[0];
  if (urlStore !== undefined) {
    throw invalidAnswerError(
      `"${urlStore}" in the answers file`,
      'only "marketplace" is allowed here, because a URL carries a password',
      `Remove "${urlStore}" and set ${urlStore === "database" ? answerEnvNames.database : answerEnvNames.redis} instead.`,
    );
  }
  return validateRawAnswers(parsed, "file");
}

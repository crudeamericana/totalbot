import { answerEnvNames, type Env, type RawAnswers } from "./raw-answers.ts";
import { validateRawAnswers } from "./validate-raw-answers.ts";

/** An empty BOTSTACK_CHANNELS means "no extra channels"; every other empty value counts as unset. */
export function readEnvAnswers(env: Env): RawAnswers {
  const value = (field: keyof typeof answerEnvNames) => {
    const text = env[answerEnvNames[field]]?.trim();
    return text === "" ? undefined : text;
  };
  const channels = env[answerEnvNames.channels];
  const draft = {
    projectName: value("projectName"),
    defaultModel: value("defaultModel"),
    channels: channels
      ?.split(",")
      .map((name) => name.trim())
      .filter((name) => name !== ""),
    memory: value("memory"),
    githubOwner: value("githubOwner"),
    githubRepo: value("githubRepo"),
    database: value("database"),
    redis: value("redis"),
  };
  return validateRawAnswers(
    Object.fromEntries(
      Object.entries(draft).filter(([, v]) => v !== undefined),
    ),
    "env",
  );
}

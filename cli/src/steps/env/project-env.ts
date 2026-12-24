import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Answers } from "../../answers/answers-schema.ts";
import { SetupError } from "../../errors.ts";
import { HttpStatusError } from "../../http/errors.ts";
import { request } from "../../http/request.ts";
import { listProjectEnv } from "./_utils/list-project-env.ts";
import { pickEntry } from "./_utils/pick-entry.ts";
import { readEnvValue } from "./read-env-value.ts";
import type { RunLog } from "../../output/run-log.ts";
import { completeStep } from "../../state/setup-state.ts";

/** Generated once and kept after that: a new one would sign every user out, or break the webhook Telegram already points at. */
const keptSecrets = [
  "BETTER_AUTH_SECRET",
  "TELEGRAM_WEBHOOK_SECRET",
  "ZIPBOT_SIGNUP_CODE",
];

/** Every variable the deployed app needs, with a fresh BETTER_AUTH_SECRET, plus what each picked channel provisioned. Store URLs come only from `stores.projectEnv`: a Marketplace integration sets its own under the app's names. Keys for pruned modules are absent because `keys` only holds what the chosen modules need. */
export function buildProjectEnv(input: {
  answers: Answers;
  stores: { projectEnv: Record<string, string> };
  keys: Record<string, string>;
  channelEnv?: Record<string, string>;
  productionUrl: string;
}): Record<string, string> {
  const code = process.env.ZIPBOT_SIGNUP_CODE;
  const mode = process.env.ZIPBOT_MODEL_MODE;
  if (mode && !["openrouter_free", "gateway"].includes(mode))
    throw new SetupError({
      step: "env",
      userMessage: "Invalid AI setup choice",
      why: "Choose free or your existing Gateway.",
      fix: "Rerun the ZipBot setup wizard.",
    });
  if (code && !/^[A-Za-z0-9_-]{32,128}$/.test(code)) {
    throw new SetupError({
      step: "env",
      userMessage: "Invalid private ZipBot setup code",
      why: "Use a random URL-safe value of 32-128 characters.",
      fix: "Rerun the ZipBot setup wizard.",
    });
  }
  return {
    ...input.stores.projectEnv,
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64url"),
    BETTER_AUTH_URL: input.productionUrl,
    BOTSTACK_DEFAULT_MODEL: input.answers.defaultModel,
    ...input.keys,
    ...input.channelEnv,
    ...(code ? { ZIPBOT_SIGNUP_CODE: code } : {}),
    ...(mode ? { ZIPBOT_MODEL_MODE: mode } : {}),
  };
}

/** Upserts each variable as encrypted for production and preview, then completes the env step. A sensitive variable is never overwritten (it can't be read back and isn't ours), an existing kept secret always wins so sessions and webhooks survive a re-run, and a variable is not written only when one entry covering production and preview already has that value. Returns whether anything was written. Values are registered as secrets before the first request and never appear in errors. */
export async function setProjectEnv(input: {
  dir: string;
  teamId: string;
  projectId: string;
  env: Record<string, string>;
  log: Pick<RunLog, "registerSecret"> & { info(message: string): void };
  /** False for a write made before the env step, which must still run in full later. Default true. */
  completesStep?: boolean;
}): Promise<{ changed: boolean }> {
  const { projectId, log } = input;
  for (const value of Object.values(input.env)) log.registerSecret(value);
  const team = `teamId=${encodeURIComponent(input.teamId)}`;
  const projectPath = `/projects/${encodeURIComponent(projectId)}/env`;

  const existing = await listProjectEnv(input);
  const read = (envId: string, key: string) =>
    readEnvValue({ ...input, envId, key, step: "env" });

  const env = { ...input.env };
  for (const name of keptSecrets) {
    const kept = pickEntry(existing, name);
    if (kept === undefined || !(name in env)) continue;
    const value =
      kept.type === "sensitive" ? undefined : await read(kept.id, name);
    if (value === undefined) delete env[name];
    else {
      log.registerSecret(value);
      env[name] = value;
    }
  }
  for (const key of Object.keys(env)) {
    if (existing.some((e) => e.key === key && e.type === "sensitive")) {
      log.info(
        `${key} is already set as a sensitive variable, so it was left as is.`,
      );
      delete env[key];
    }
  }
  for (const [key, value] of Object.entries(env)) {
    const covering = existing.find(
      (e) =>
        e.key === key &&
        e.target?.includes("production") === true &&
        e.target.includes("preview"),
    );
    if (covering === undefined) continue;
    const stored = await read(covering.id, key);
    if (stored !== undefined) log.registerSecret(stored);
    if (stored === value) delete env[key];
  }

  for (const [key, value] of Object.entries(env)) {
    await request("vercel", {
      method: "POST",
      path: `/v10${projectPath}?upsert=true&${team}`,
      body: {
        key,
        value,
        type: key === "ZIPBOT_SIGNUP_CODE" ? "sensitive" : "encrypted",
        target: ["production", "preview"],
      },
      schema: z.looseObject({}),
      step: "env",
    }).catch((error: Error) => {
      if (error instanceof HttpStatusError)
        throw new SetupError({
          step: "env",
          userMessage: `Vercel would not set ${key} on the project`,
          why: `Vercel answered with status ${error.status}.`,
          fix: "Check that your Vercel account can edit this project's environment variables.",
        });
      throw error;
    });
  }
  if (input.completesStep !== false) await completeStep(input.dir, "env");
  return { changed: Object.keys(env).length > 0 };
}

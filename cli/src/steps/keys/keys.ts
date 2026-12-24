import type { PromptFn } from "../../answers/prompt-fn.ts";
import { SetupError } from "../../errors.ts";
import { openBrowser } from "../../output/open-browser.ts";
import type { RunLog } from "../../output/run-log.ts";
import type { KeySpec, KeyVerdict } from "./key-spec.ts";
import { validateComposioKey } from "./validators/composio.ts";

const attempts = 3;

export type KeysLog = Pick<RunLog, "registerSecret"> & {
  info(message: string): void;
};

const composioKey: KeySpec = {
  env: "COMPOSIO_API_KEY",
  label: "Composio API key",
  link: "https://dashboard.composio.dev/~/project/api-keys",
  validate: validateComposioKey,
};

export const setupKeys: readonly KeySpec[] = [composioKey];

/** Each key is checked as it's entered. A valid key in `env` wins, then a valid one already `saved` on the Vercel project, then one is asked for. Values are registered as secrets and returned by env name; nothing is written to setup state. */
export async function collectKeys(input: {
  env: Record<string, string | undefined>;
  /** The keys as the Vercel project has them, so a stopped run doesn't ask for them again. */
  saved?: Record<string, string | undefined>;
  prompt: PromptFn;
  log: KeysLog;
  yes: boolean;
  allowSkipComposio?: boolean;
  open?: (url: string) => void;
}): Promise<Record<string, string>> {
  const { env, prompt, log } = input;

  async function collectOne(spec: KeySpec): Promise<string | undefined> {
    const fromEnv = (env[spec.env] ?? "").trim();
    const saved = (input.saved?.[spec.env] ?? "").trim();
    async function reuseSaved(): Promise<KeyVerdict | undefined> {
      if (saved === "") return undefined;
      log.registerSecret(saved);
      const verdict = await spec.validate(saved);
      if (verdict.ok) log.info(`✓ ${spec.label}: already saved`);
      else
        log.info(
          `The ${spec.label} saved on the Vercel project wasn't accepted (${verdict.why})${input.yes ? "." : ", so setup asks for it again."}`,
        );
      return verdict;
    }
    const failed = (why: string) =>
      new SetupError({
        step: "keys",
        userMessage: `The ${spec.label} is missing or wrong`,
        why,
        fix: `Get a key at ${spec.link}, set ${spec.env} to it.`,
      });

    if (input.yes) {
      if (fromEnv === "") {
        const reused = await reuseSaved();
        if (reused?.ok === true) return saved;
        if (input.allowSkipComposio) return undefined;
        throw failed(
          reused === undefined
            ? `${spec.env} is not set.`
            : `${spec.env} is not set, and ${reused.why} (the one saved on the Vercel project).`,
        );
      }
      log.registerSecret(fromEnv);
      const verdict = await spec.validate(fromEnv);
      if (!verdict.ok) throw failed(`${verdict.why} (${spec.env}).`);
      return fromEnv;
    }

    if (fromEnv !== "") {
      log.registerSecret(fromEnv);
      if ((await spec.validate(fromEnv)).ok) return fromEnv;
      log.info(`The ${spec.env} in the environment wasn't accepted.`);
    }
    if ((await reuseSaved())?.ok === true) return saved;

    log.info(`Get your ${spec.label} at ${spec.link}`);
    const choice = await prompt.select({
      message: input.allowSkipComposio
        ? "Connect apps now, or skip and start chatting?"
        : `Open ${spec.link} to get your ${spec.label}?`,
      options: [
        ...(input.allowSkipComposio
          ? [{ value: "later", label: "Skip for now (recommended)" } as const]
          : []),
        { value: "open", label: "Open it in my browser" },
        { value: "skip", label: "I have it already" },
      ],
    });
    if (choice === "later") return undefined;
    if (choice === "open") (input.open ?? openBrowser)(spec.link);
    async function ask(attempt: number): Promise<string> {
      const value = (
        await prompt.password({ message: `Paste your ${spec.label}` })
      ).trim();
      log.registerSecret(value);
      const verdict =
        value === ""
          ? { ok: false as const, why: `No ${spec.label} was entered` }
          : await spec.validate(value);
      if (verdict.ok) return value;
      if (attempt + 1 >= attempts)
        throw failed(`${verdict.why}, ${attempts} times.`);
      log.info(`${verdict.why}. Copy it again from ${spec.link}`);
      return ask(attempt + 1);
    }
    return ask(0);
  }

  const collected: Record<string, string> = {};
  for (const spec of setupKeys) {
    const value = await collectOne(spec);
    if (value !== undefined) collected[spec.env] = value;
  }
  return collected;
}

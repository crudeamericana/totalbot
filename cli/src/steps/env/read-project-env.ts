import type { RunLog } from "../../output/run-log.ts";
import { listProjectEnv } from "./_utils/list-project-env.ts";
import { pickEntry } from "./_utils/pick-entry.ts";
import { readEnvValue } from "./read-env-value.ts";

/** Reads the asked variables (production entry, one read each, as only that read decrypts) and registers each value as a secret. A name Vercel doesn't have, or won't decrypt, is undefined. */
export async function readProjectEnv(input: {
  teamId: string;
  projectId: string;
  names: string[];
  log: Pick<RunLog, "registerSecret">;
}): Promise<Record<string, string | undefined>> {
  const entries = await listProjectEnv(input);
  const result: Record<string, string | undefined> = {};
  for (const name of input.names) {
    const entry = pickEntry(entries, name);
    const value =
      entry === undefined || entry.type === "sensitive"
        ? undefined
        : await readEnvValue({
            ...input,
            envId: entry.id,
            key: name,
            step: "env",
          });
    if (value !== undefined) input.log.registerSecret(value);
    result[name] = value;
  }
  return result;
}

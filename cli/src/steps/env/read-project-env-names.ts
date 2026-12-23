import { listProjectEnv } from "./_utils/list-project-env.ts";
import { pickEntry } from "./_utils/pick-entry.ts";

/** Which of the asked variables the project has for production. Asks Vercel for no values, so a secret never enters this process. */
export async function readProjectEnvNames(input: {
  teamId: string;
  projectId: string;
  names: string[];
}): Promise<Set<string>> {
  const entries = await listProjectEnv(input);
  return new Set(
    input.names.filter((name) => pickEntry(entries, name) !== undefined),
  );
}

import type { ProjectEnvEntry } from "./list-project-env.ts";

/** The entry that applies to production; a preview-only or development-only entry is not one. */
export function pickEntry(
  entries: ProjectEnvEntry[],
  key: string,
): ProjectEnvEntry | undefined {
  return entries.find(
    (e) => e.key === key && e.target?.includes("production") === true,
  );
}

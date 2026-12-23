import { statSync } from "node:fs";
import { readState } from "./_utils/read-state.ts";
import { missingStateError } from "./_utils/setup-state-error.ts";
import { writeState } from "./_utils/write-state.ts";

/** The template ref the download step installed, kept so a later run can restore a pruned module from the same version. A local template folder is not a version, so it is never recorded. */
export async function recordTemplateRef(
  dir: string,
  ref: string,
): Promise<void> {
  if (statSync(ref, { throwIfNoEntry: false })?.isDirectory() === true) return;
  const state = await readState(dir, "download");
  if (state === undefined) throw missingStateError("download");
  await writeState(dir, { ...state, templateRef: ref });
}

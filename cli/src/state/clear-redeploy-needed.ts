import { readState } from "./_utils/read-state.ts";
import { missingStateError } from "./_utils/setup-state-error.ts";
import { writeState } from "./_utils/write-state.ts";

export async function clearRedeployNeeded(dir: string): Promise<void> {
  const state = await readState(dir, "deploy");
  if (state === undefined) throw missingStateError("deploy");
  if (state.redeployNeeded !== true) return;
  await writeState(dir, { ...state, redeployNeeded: undefined });
}

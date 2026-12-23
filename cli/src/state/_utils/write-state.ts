import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { setupStateSchema, type SetupState } from "../setup-state-schema.ts";
import { findSecretField } from "./find-secret-field.ts";
import { secretInStateError, setupStatePath } from "./setup-state-error.ts";

export async function writeState(
  dir: string,
  state: SetupState,
): Promise<void> {
  const secretField = findSecretField(state.answers);
  if (secretField !== undefined) throw secretInStateError(secretField);
  const path = setupStatePath(dir);
  const temporaryPath = `${path}.tmp`;
  await mkdir(`${dir}/.botstack`, { recursive: true });
  try {
    await writeFile(
      temporaryPath,
      `${JSON.stringify(setupStateSchema.parse(state), null, 2)}\n`,
    );
    await rename(temporaryPath, path);
  } catch (caught) {
    await rm(temporaryPath, { recursive: true, force: true });
    throw caught;
  }
}

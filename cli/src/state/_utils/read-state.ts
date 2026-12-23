import { readFile } from "node:fs/promises";
import { setupStateSchema, type SetupState } from "../setup-state-schema.ts";
import type { SetupStep } from "../../errors.ts";
import {
  corruptStateError,
  setupStatePath,
  unreadableStateError,
} from "./setup-state-error.ts";

export async function readState(
  dir: string,
  step: SetupStep,
): Promise<SetupState | undefined> {
  const text = await readFile(setupStatePath(dir), "utf8").catch(
    (caught: Error) => caught,
  );
  if (text instanceof Error) {
    if ("code" in text && text.code === "ENOENT") return undefined;
    throw unreadableStateError(dir, step, text);
  }
  const json = await Promise.resolve(text)
    .then((source): unknown => JSON.parse(source))
    .catch((caught: Error) => caught);
  if (json instanceof Error) throw corruptStateError(dir, step, json);
  const parsed = setupStateSchema.safeParse(json);
  if (!parsed.success) throw corruptStateError(dir, step, parsed.error);
  return parsed.data;
}

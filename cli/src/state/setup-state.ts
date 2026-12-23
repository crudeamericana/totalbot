import type { SetupStep } from "../errors.ts";
import { readState } from "./_utils/read-state.ts";
import { missingStateError } from "./_utils/setup-state-error.ts";
import { writeState } from "./_utils/write-state.ts";
import type { PublicAnswers } from "../answers/answers-schema.ts";
import type { ResourceKind, SetupState } from "./setup-state-schema.ts";

export type { ResourceKind, SetupState } from "./setup-state-schema.ts";
export { recordTemplateRef } from "./record-template-ref.ts";

/** Returns undefined when no setup has started; throws a SetupError when the file is damaged. */
export function loadSetupState(
  dir: string,
  step: SetupStep,
): Promise<SetupState | undefined> {
  return readState(dir, step);
}

/** Creates the state with `answers`, or replaces the answers of an existing one. Throws if `answers` has a secret-looking field. */
export async function saveAnswers(
  dir: string,
  answers: PublicAnswers,
): Promise<void> {
  const existing = await readState(dir, "answers");
  await writeState(dir, {
    version: 1,
    completedSteps: [],
    resources: [],
    ...existing,
    answers,
  });
}

async function requireState(dir: string, step: SetupStep): Promise<SetupState> {
  const state = await readState(dir, step);
  if (state === undefined) throw missingStateError(step);
  return state;
}

/** Call before creating the resource. Identity is (kind, name), so repeating it keeps one record. */
export async function recordIntent(
  dir: string,
  step: SetupStep,
  kind: ResourceKind,
  name: string,
): Promise<void> {
  const state = await requireState(dir, step);
  if (state.resources.some((r) => r.kind === kind && r.name === name)) return;
  await writeState(dir, {
    ...state,
    resources: [
      ...state.resources,
      { kind, name, status: "intended", createdAt: new Date().toISOString() },
    ],
  });
}

/** Marks the (kind, name) record created with its id, adding the record if no intent was recorded. */
export async function recordCreated(
  dir: string,
  step: SetupStep,
  kind: ResourceKind,
  name: string,
  id: string,
  /** Where the resource points: a webhook's address, or the address a deployment was built for. */
  url?: string,
): Promise<void> {
  const state = await requireState(dir, step);
  const at = url === undefined ? {} : { url };
  const found = state.resources.some((r) => r.kind === kind && r.name === name);
  await writeState(dir, {
    ...state,
    resources: found
      ? state.resources.map((r) =>
          r.kind === kind && r.name === name
            ? { ...r, id, status: "created", ...at }
            : r,
        )
      : [
          ...state.resources,
          {
            kind,
            name,
            id,
            status: "created",
            createdAt: new Date().toISOString(),
            ...at,
          },
        ],
  });
}

export async function completeStep(
  dir: string,
  step: SetupStep,
): Promise<void> {
  const state = await requireState(dir, step);
  if (state.completedSteps.includes(step)) return;
  await writeState(dir, {
    ...state,
    completedSteps: [...state.completedSteps, step],
  });
}

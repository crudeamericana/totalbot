import type { SetupStep } from "./errors.ts";

export class NothingToResumeError extends Error {
  readonly _tag = "NothingToResumeError";
  override readonly name = "NothingToResumeError";
  readonly dir: string;

  constructor(dir: string) {
    super(`There is nothing to resume in ${dir}`);
    this.dir = dir;
  }
}

/** Thrown only when `BOTSTACK_E2E_STOP_AFTER` names a step, so an end-to-end test can interrupt a run between two steps. */
export class StoppedForTestError extends Error {
  readonly _tag = "StoppedForTestError";
  override readonly name = "StoppedForTestError";
  readonly step: SetupStep;

  constructor(step: SetupStep) {
    super(`Stopped after ${step} for a test.`);
    this.step = step;
  }
}

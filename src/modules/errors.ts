import "server-only";
import { BotstackError } from "~/server/errors";
import type { ErrorAction } from "~/server/errors";

export class NotImplementedModuleError extends BotstackError {
  readonly _tag = "NotImplementedModuleError";
  readonly trpcCode = "NOT_IMPLEMENTED";
  readonly userMessage: string;

  /** `feature` reads as the start of a sentence, for example "The Slack channel". */
  constructor(
    feature: string,
    moduleId: string,
    options: { action?: ErrorAction } = {},
  ) {
    super(`module ${moduleId} is a stub`, options);
    this.userMessage = `${feature} isn't built yet in this app. Build it in src/modules/${moduleId}, or run python setup.py again from your downloaded Totalbot folder and pick a different option.`;
  }
}

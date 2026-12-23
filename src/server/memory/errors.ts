import "server-only";
import { BotstackError } from "~/server/errors";

export class MemoryFileNotFoundError extends BotstackError {
  readonly _tag = "MemoryFileNotFoundError";
  readonly trpcCode = "NOT_FOUND";
  readonly userMessage = "That memory file isn't there anymore.";

  constructor() {
    super("memory file not found");
  }
}

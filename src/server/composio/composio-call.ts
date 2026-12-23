import "server-only";
import { ComposioUnavailableError } from "~/server/composio/errors";
import { log } from "~/server/clients/log";
import { BotstackError } from "~/server/errors";

/** Runs one Composio call; any failure becomes `ComposioUnavailableError`, logged by operation name only. */
export const composioCall = async <Result>(
  operation: string,
  call: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await call();
  } catch (error) {
    if (error instanceof BotstackError) throw error;
    log.warn("Composio call failed", {
      operation,
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw new ComposioUnavailableError();
  }
};

import "server-only";
import { SlackConnectionError } from "~/server/channels/errors";
import { log } from "~/server/clients/log";

/** Runs one Composio call for Slack; any failure becomes `SlackConnectionError`, logged by operation name only. */
export const composioCall = async <Result>(
  operation: string,
  call: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await call();
  } catch (error) {
    log.warn("Composio call failed", {
      operation,
      errorName: error instanceof Error ? error.name : "unknown",
    });
    throw new SlackConnectionError(operation);
  }
};

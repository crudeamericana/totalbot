import "server-only";
import { composioCall } from "~/server/channels/slack/_utils/composio-call";
import { composioClient } from "~/server/clients/composio";

// Composio's client errors carry the HTTP status; a 404 means it's already gone.
const alreadyGone = (error: Error) => "status" in error && error.status === 404;

const ignoreAlreadyGone =
  <Result>(call: () => Promise<Result>) =>
  () =>
    call().catch((error: Error) => {
      if (alreadyGone(error)) return null;
      throw error;
    });

/** Deletes a Slack connection's trigger (when it has one) and then the connection; either already gone counts as done. */
export const removeSlackConnection = async (input: {
  connectedAccountId: string;
  triggerId: string | null;
}): Promise<void> => {
  const { triggerId } = input;
  if (triggerId !== null) {
    await composioCall(
      "triggers.delete",
      ignoreAlreadyGone(() => composioClient().triggers.delete(triggerId)),
    );
  }
  await composioCall(
    "connectedAccounts.delete",
    ignoreAlreadyGone(() =>
      composioClient().connectedAccounts.delete(input.connectedAccountId),
    ),
  );
};

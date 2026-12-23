import "server-only";
import { env } from "~/env";
import { SlackConnectionError } from "~/server/channels/errors";
import { composioCall } from "~/server/channels/slack/_utils/composio-call";
import { composioClient } from "~/server/clients/composio";

/** Composio's page where the owner connects their Slack; it sends them back to Settings, which calls `finishSlack`. */
export const startSlackConnection = async (input: {
  ownerId: string;
  authConfigId: string;
}): Promise<string> => {
  const request = await composioCall("connectedAccounts.link", () =>
    composioClient().connectedAccounts.link(input.ownerId, input.authConfigId, {
      callbackUrl: `${env.BETTER_AUTH_URL}/settings?slack=done`,
      // A reconnect, or a retry after a connect that didn't finish, already has a connection; finishing picks the newest.
      allowMultiple: true,
    }),
  );
  if (!request.redirectUrl) {
    throw new SlackConnectionError("connectedAccounts.link without a URL");
  }
  return request.redirectUrl;
};

import "server-only";
import { SlackNotConnectedError } from "~/server/channels/errors";
import { composioCall } from "~/server/channels/slack/_utils/composio-call";
import { composioClient } from "~/server/clients/composio";

/** The id of the owner's newest active `slackbot` connection under `authConfigId`; `SlackNotConnectedError` without one. */
export const newestSlackConnection = async (input: {
  ownerId: string;
  authConfigId: string;
}): Promise<string> => {
  // The SDK's list items carry no user id, so `userIds` here is the owner filter.
  const { items } = await composioCall("connectedAccounts.list", () =>
    composioClient().connectedAccounts.list({
      userIds: [input.ownerId],
      toolkitSlugs: ["slackbot"],
      authConfigIds: [input.authConfigId],
      statuses: ["ACTIVE"],
    }),
  );
  // Filtered again here: a slackbot connection under another auth config isn't this app's Slack.
  const newest = items
    .filter((item) => item.authConfig.id === input.authConfigId)
    .reduce<(typeof items)[number] | undefined>(
      (best, item) =>
        best === undefined || item.createdAt > best.createdAt ? item : best,
      undefined,
    );
  if (newest === undefined) throw new SlackNotConnectedError();
  return newest.id;
};

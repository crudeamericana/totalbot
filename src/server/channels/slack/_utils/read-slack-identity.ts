import "server-only";
import { z } from "zod";
import { SlackIdentityError } from "~/server/channels/errors";
import { composioCall } from "~/server/channels/slack/_utils/composio-call";
import { composioClient } from "~/server/clients/composio";
import { log } from "~/server/clients/log";

// Slack's `auth.test` for the bot token: parse only the fields used.
const botIdentity = z.object({
  user_id: z.string().min(1),
  team_id: z.string().min(1),
  team: z.string().optional(),
  user: z.string().min(1).optional(),
});

const runIdentityTool = async (
  slug: string,
  input: { ownerId: string; connectedAccountId: string },
) => {
  const result = await composioCall(`tools.execute ${slug}`, () =>
    composioClient().tools.execute(slug, {
      userId: input.ownerId,
      connectedAccountId: input.connectedAccountId,
      arguments: {},
      // Composio refuses "latest" without this; the slackbot toolkit has no version pinned here.
      dangerouslySkipVersionCheck: true,
    }),
  );
  if (!result.successful) {
    log.warn("Slack identity tool failed", {
      slug,
      error: (result.error ?? "").slice(0, 200),
    });
    throw new SlackIdentityError(`${slug} failed`);
  }
  return result.data;
};

/**
 * Who the bot is on one connection (`SLACKBOT_TEST_AUTH`). It can't name the person who connected: Composio masks
 * their own token and the connection lacks `users.profile:read`, so they claim the link with a code instead.
 */
export const readSlackIdentity = async (input: {
  ownerId: string;
  connectedAccountId: string;
}) => {
  const bot = botIdentity.safeParse(
    await runIdentityTool("SLACKBOT_TEST_AUTH", input),
  );
  if (!bot.success) throw new SlackIdentityError("bot user_id or team_id");
  return {
    teamId: bot.data.team_id,
    teamName: bot.data.team ?? bot.data.team_id,
    botUserId: bot.data.user_id,
    botName: bot.data.user ?? null,
  };
};

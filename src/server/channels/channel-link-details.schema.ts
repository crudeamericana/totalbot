import { z } from "zod";

/** Where Photon sends a message to this person: saved from their last message, so a routine can reach them. Absent until they message the bot. */
const photonAddress = z.object({
  spaceId: z.string().min(1),
  senderId: z.string().min(1),
});

/**
 * What `ChannelLink.details` holds, by channel. Telegram's `externalId` is Photon's `sentBy.handle`.
 * A Slack link with a null `slackUserId` waits for its owner to post `link <code>`; `userName` exists only on older links.
 */
export const channelLinkDetails = z.discriminatedUnion("channel", [
  z.object({
    channel: z.literal("slack"),
    connectedAccountId: z.string().min(1),
    triggerId: z.string().min(1),
    teamId: z.string().min(1),
    slackUserId: z.string().min(1).nullable(),
    botUserId: z.string().min(1),
    botName: z.string().nullish(),
    teamName: z.string(),
    userName: z.string().nullish(),
  }),
  z.object({
    channel: z.literal("imessage"),
    assignmentId: z.string().min(1),
    botNumber: z.string().min(1),
    address: photonAddress.nullish(),
  }),
  z.object({
    channel: z.literal("telegram"),
    displayName: z.string().nullable(),
    address: photonAddress.nullish(),
  }),
]);

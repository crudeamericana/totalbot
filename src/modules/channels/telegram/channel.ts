import "server-only";
import { env } from "~/modules/channels/telegram/env";
import type { ChannelModule } from "~/modules/channels/types";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { ChannelAddressMissingError } from "~/server/channels/errors";
import { createTelegramLink } from "~/server/channels/create-telegram-link";
import { readPhotonMessage } from "~/server/clients/photon/read-photon-message";
import { sendPhotonText } from "~/server/clients/photon/send-photon-text";
import { sendPhotonTyping } from "~/server/clients/photon/send-photon-typing";

// Telegram's sendMessage takes at most 4096 characters.
const telegramReplyLimit = 4096;

export const telegramChannel: ChannelModule = {
  id: "telegram",
  source: "photon",
  connectHint: "connect Telegram in Settings",
  connect: {
    kind: "link",
    createLink: (input) =>
      createTelegramLink({
        ...input,
        botUsername: env.PHOTON_TELEGRAM_BOT_USERNAME,
      }),
  },
  send: async ({ link, text, botName }) => {
    const details = channelLinkDetails.safeParse(link.details);
    const address =
      details.success && details.data.channel === "telegram"
        ? details.data.address
        : null;
    if (address === null || address === undefined) {
      throw new ChannelAddressMissingError({ channel: "telegram", botName });
    }
    await sendPhotonText({ ...address, text, limit: telegramReplyLimit });
  },
  parse: async (event) => {
    const message = readPhotonMessage(event, "telegram");
    // `handle` is the numeric Telegram id, which survives a rename; `chat:` handles are groups, which Photon bots don't answer.
    if (message === null || message.handle.startsWith("chat:")) return null;
    const conversation = {
      spaceId: message.spaceId,
      senderId: message.agentId,
    };
    return {
      channel: "telegram",
      externalId: message.handle,
      ownerId: null,
      text: message.text,
      address: conversation,
      reply: {
        send: (text) =>
          sendPhotonText({ ...conversation, text, limit: telegramReplyLimit }),
        typing: () => sendPhotonTyping(conversation),
      },
    };
  },
};

import "server-only";
import type { ChannelModule } from "~/modules/channels/types";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";
import { ChannelAddressMissingError } from "~/server/channels/errors";
import { readPhotonMessage } from "~/server/clients/photon/read-photon-message";
import { sendPhotonText } from "~/server/clients/photon/send-photon-text";
import { sendPhotonTyping } from "~/server/clients/photon/send-photon-typing";

// Photon's text has no maximum; 4000 keeps a reply to a readable bubble size.
const imessageReplyLimit = 4000;

export const imessageChannel: ChannelModule = {
  id: "imessage",
  source: "photon",
  connectHint: "add your number for iMessage in Settings",
  connect: { kind: "phone" },
  send: async ({ link, text, botName }) => {
    const details = channelLinkDetails.safeParse(link.details);
    const address =
      details.success && details.data.channel === "imessage"
        ? details.data.address
        : null;
    if (address === null || address === undefined) {
      throw new ChannelAddressMissingError({ channel: "imessage", botName });
    }
    await sendPhotonText({ ...address, text, limit: imessageReplyLimit });
  },
  parse: async (event) => {
    const message = readPhotonMessage(event, "imessage");
    if (message === null) return null;
    const conversation = {
      spaceId: message.spaceId,
      senderId: message.agentId,
    };
    return {
      channel: "imessage",
      externalId: message.handle,
      ownerId: null,
      text: message.text,
      address: conversation,
      reply: {
        send: (text) =>
          sendPhotonText({ ...conversation, text, limit: imessageReplyLimit }),
        typing: () => sendPhotonTyping(conversation),
      },
    };
  },
};

import type { ChannelContext } from "../../channel-setup.ts";

/** Where Photon delivers the bot's messages. */
export const photonWebhookUrl = (ctx: ChannelContext) =>
  `${ctx.vercel.productionUrl}/api/channels/photon`;

import type { ChannelContext } from "../../channel-setup.ts";

/** The name of the bot's Photon webhook record in setup.json. */
export const photonWebhookRecord = (ctx: ChannelContext) =>
  `${ctx.projectName}-photon`;

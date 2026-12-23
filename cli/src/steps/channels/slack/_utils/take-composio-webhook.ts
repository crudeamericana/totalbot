import type { ChannelContext } from "../../channel-setup.ts";

/** Whether the person asked setup to point a subscription that sends elsewhere at this bot. */
export const takeComposioWebhook = (ctx: ChannelContext) =>
  (ctx.env.BOTSTACK_COMPOSIO_TAKE_WEBHOOK ?? "").trim() === "1";

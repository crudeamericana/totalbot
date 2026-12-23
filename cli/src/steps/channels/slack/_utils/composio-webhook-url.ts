import type { ChannelContext } from "../../channel-setup.ts";

/** Where Composio delivers trigger events: the app's `/api/composio/triggers` on the production address. */
export const composioWebhookUrl = (ctx: ChannelContext) =>
  `${ctx.vercel.productionUrl}/api/composio/triggers`;

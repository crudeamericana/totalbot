import type { ChannelContext } from "../../channel-setup.ts";

/** The setup.json record of the Composio project's webhook subscription, which this bot owns. */
export const composioWebhookRecord = (ctx: ChannelContext) =>
  `${ctx.projectName}-composio`;

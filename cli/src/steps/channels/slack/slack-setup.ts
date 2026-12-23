import type { ChannelSetup } from "../channel-setup.ts";
import { composioApiKey } from "./_utils/composio-api-key.ts";
import { ensureAuthConfig } from "./_utils/ensure-auth-config.ts";
import { ensureWebhookSubscription } from "./_utils/ensure-webhook-subscription.ts";
import { moveComposioWebhook } from "./_utils/move-composio-webhook.ts";

/**
 * Slack through Composio's managed Slack bot: one auth config that people connect their own Slack through, and the Composio project's webhook subscription, which delivers their messages to the app.
 * Both go over Composio's REST API with the key from the keys step, which is why `COMPOSIO_API_KEY` is read back here.
 */
export const slackSetup: ChannelSetup = {
  id: "slack",
  envNames: [
    "COMPOSIO_API_KEY",
    "COMPOSIO_SLACK_AUTH_CONFIG_ID",
    "COMPOSIO_WEBHOOK_SECRET",
  ],

  async provision(ctx) {
    const apiKey = composioApiKey(ctx, "channels");
    const authConfig = await ensureAuthConfig(ctx, apiKey);
    const webhook = await ensureWebhookSubscription(ctx, apiKey);
    const changed =
      authConfig.created ||
      webhook.changed ||
      ctx.existingEnv.COMPOSIO_SLACK_AUTH_CONFIG_ID !== authConfig.id;
    if (!changed) ctx.log.info("✓ Slack: already done");
    return {
      env: {
        COMPOSIO_SLACK_AUTH_CONFIG_ID: authConfig.id,
        COMPOSIO_WEBHOOK_SECRET: webhook.secret,
      },
      changed,
    };
  },

  connect: moveComposioWebhook,
};

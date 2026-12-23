import "server-only";
import type { ChannelId } from "~/generated/prisma/enums";

/** What the bot sees of a trigger: never the Composio trigger id. */
export const triggerSummary = (subscription: {
  id: string;
  name: string;
  toolkitSlug: string;
  instructions: string | null;
  enabled: boolean;
  outputFormat: string | null;
  outputChannels: ChannelId[];
}) => ({
  id: subscription.id,
  name: subscription.name,
  app: subscription.toolkitSlug,
  instructions: subscription.instructions,
  enabled: subscription.enabled,
  output:
    subscription.outputFormat === null
      ? null
      : {
          format: subscription.outputFormat,
          channels: subscription.outputChannels,
        },
});

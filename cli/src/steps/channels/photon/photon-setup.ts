import type { ChannelSetup } from "../channel-setup.ts";
import { ensureTelegramBot } from "./_utils/ensure-telegram-bot.ts";
import { movePhotonWebhook } from "./_utils/move-photon-webhook.ts";
import { oncePerContext } from "./_utils/once-per-context.ts";
import { provisionPhotonProject } from "./_utils/provision-photon-project.ts";

const sharedEnvNames = [
  "PHOTON_PROJECT_ID",
  "PHOTON_API_KEY",
  "PHOTON_WEBHOOK_SECRET",
];
const provisionShared = oncePerContext(provisionPhotonProject);
const connectShared = oncePerContext(movePhotonWebhook);

/**
 * iMessage or Telegram through Photon Beta. Both use one Photon project and webhook, set up once per run whichever is picked; Telegram adds its bot.
 * iMessage needs nothing more here: each person adds their own number in Settings.
 */
export function photonSetup(id: "imessage" | "telegram"): ChannelSetup {
  return {
    id,
    envNames:
      id === "telegram"
        ? [...sharedEnvNames, "PHOTON_TELEGRAM_BOT_USERNAME"]
        : sharedEnvNames,
    // Read by name too: a secret marked sensitive in Vercel reads back as unset, and must not be replaced.
    presenceNames: ["PHOTON_API_KEY", "PHOTON_WEBHOOK_SECRET"],

    async provision(ctx) {
      const shared = await provisionShared(ctx);
      if (id === "imessage") {
        if (!shared.changed) ctx.log.info("✓ iMessage: already done");
        return { env: shared.env, changed: shared.changed };
      }
      const bot = await ensureTelegramBot(ctx, shared.projectId);
      const env = { ...shared.env, PHOTON_TELEGRAM_BOT_USERNAME: bot.username };
      const changed =
        shared.changed ||
        bot.created ||
        ctx.existingEnv.PHOTON_TELEGRAM_BOT_USERNAME !== bot.username;
      if (!changed) ctx.log.info("✓ Telegram: already done");
      return { env, changed };
    },

    connect: connectShared,
  };
}

import "server-only";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";
import { env as appEnv } from "~/env";
import { ChannelNotSetUpError } from "~/server/channels/errors";

const message =
  "PHOTON_TELEGRAM_BOT_USERNAME is required, for example my_bot (the Telegram bot's username, without the @)";

/** @public Read by the module manifest test, which checks it against module.json. */
export const envSchema = {
  PHOTON_TELEGRAM_BOT_USERNAME: z
    .string({ error: message })
    .min(1, { error: message }),
};

export const env =
  appEnv.ZIPBOT_LOCAL_WEB_ONLY === "1"
    ? {
        get PHOTON_TELEGRAM_BOT_USERNAME(): string {
          throw new ChannelNotSetUpError("telegram");
        },
      }
    : createEnv({
        server: envSchema,
        runtimeEnv: {
          PHOTON_TELEGRAM_BOT_USERNAME:
            process.env.PHOTON_TELEGRAM_BOT_USERNAME,
        },
        skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION),
        emptyStringAsUndefined: true,
      });

import "server-only";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";
import { env as appEnv } from "~/env";
import { ChannelNotSetUpError } from "~/server/channels/errors";

const message =
  "COMPOSIO_SLACK_AUTH_CONFIG_ID is required, for example ac_example (the Composio auth config for Slack)";

/** @public Read by the module manifest test, which checks it against module.json. */
export const envSchema = {
  COMPOSIO_SLACK_AUTH_CONFIG_ID: z
    .string({ error: message })
    .min(1, { error: message }),
};

export const env =
  appEnv.ZIPBOT_LOCAL_WEB_ONLY === "1"
    ? {
        get COMPOSIO_SLACK_AUTH_CONFIG_ID(): string {
          throw new ChannelNotSetUpError("slack");
        },
      }
    : createEnv({
        server: envSchema,
        runtimeEnv: {
          COMPOSIO_SLACK_AUTH_CONFIG_ID:
            process.env.COMPOSIO_SLACK_AUTH_CONFIG_ID,
        },
        skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION),
        emptyStringAsUndefined: true,
      });

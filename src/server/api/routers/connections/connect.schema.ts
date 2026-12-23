import { z } from "zod";

// An app path only, so the callback can never leave the app (no `//host`, scheme or `..`).
const appPath = z
  .string()
  .regex(
    /^\/(connections|bots\/c[a-z0-9]{20,32})$/,
    "Use a path inside the app",
  );

export const connectInput = z.object({
  // Slack is a channel people message the bot on, never an app they connect.
  toolkit: z
    .string()
    .min(1)
    .refine((toolkit) => toolkit !== "slackbot", "Choose another app"),
  returnTo: appPath,
  replaceAccountId: z.string().optional(),
});

export const connectOutput = z.object({ redirectUrl: z.string().url() });

export type ConnectInput = z.infer<typeof connectInput>;

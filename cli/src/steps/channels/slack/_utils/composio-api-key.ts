import { SetupError, type SetupStep } from "../../../../errors.ts";
import type { ChannelContext } from "../../channel-setup.ts";

/**
 * The Composio key the keys step saved on the Vercel project, read back with the channel's variables so it is there on every run, even one that skipped the keys step.
 * A key Vercel won't give back (a sensitive variable) can come from COMPOSIO_API_KEY in setup's own environment instead. Either way it is registered as a secret before use.
 */
export function composioApiKey(ctx: ChannelContext, step: SetupStep): string {
  const key =
    ctx.existingEnv.COMPOSIO_API_KEY ?? ctx.env.COMPOSIO_API_KEY ?? "";
  if (key.trim() !== "") {
    ctx.log.registerSecret(key.trim());
    return key.trim();
  }
  throw new SetupError({
    step,
    userMessage:
      "Setup couldn't read your Composio API key from the Vercel project",
    why: "Slack goes through Composio, and setup reads the key the keys step saved. It's missing, or it is a sensitive variable Vercel never lets anyone read back.",
    fix: "Set COMPOSIO_API_KEY to your Composio key (from https://dashboard.composio.dev/~/project/api-keys) in the terminal you run setup from.",
    nextCommand: "resume",
  });
}

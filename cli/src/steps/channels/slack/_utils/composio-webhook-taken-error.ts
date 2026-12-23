import { SetupError, type SetupStep } from "../../../../errors.ts";

/** The Composio project's one webhook subscription sends to `url`, which isn't this bot's address now or before: another bot or app holds it. */
export const composioWebhookTakenError = (url: string, step: SetupStep) =>
  new SetupError({
    step,
    userMessage: `This Composio project already sends its webhooks to ${url}. Use a Composio project of its own for this bot (new key in the keys step), or delete that subscription.`,
    why: "Composio allows one webhook subscription per project, and this one points at another address.",
    fix: "Or set BOTSTACK_COMPOSIO_TAKE_WEBHOOK=1 to point it at this bot; whatever it serves now stops getting Composio's events.",
    nextCommand: "resume",
  });

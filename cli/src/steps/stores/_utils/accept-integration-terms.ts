import type { PromptFn } from "../../../answers/prompt-fn.ts";
import type { Machine } from "../../../clis/machine.ts";
import { offerToRun } from "../../../clis/offer-to-run.ts";
import { vercelCommand } from "../../../clis/vercel/vercel-command.ts";

/**
 * Offers to run `vercel integration accept-terms` on the team the person chose, where they read and accept the terms themselves.
 * False when declined, under `--yes` (Botstack never accepts terms for anyone) or when the command fails; the caller then uses the browser.
 */
export async function acceptIntegrationTerms(input: {
  machine: Machine;
  prompt: PromptFn;
  yes: boolean;
  integration: { slug: string; label: string };
  teamSlug: string;
  info: (message: string) => void;
}): Promise<boolean> {
  const { integration, teamSlug } = input;
  if (input.yes) return false;
  const go = await offerToRun({
    prompt: input.prompt,
    question: `${integration.label} isn't installed on your Vercel team ${teamSlug}. Install it now? You'll read and accept its terms here.`,
    runLabel: "Show the terms and install it",
    declineLabel: "Install it in the browser instead",
  });
  if (!go) return false;
  const args = [
    "integration",
    "accept-terms",
    integration.slug,
    "--scope",
    teamSlug,
  ];
  const shown = `vercel ${args.join(" ")}`;
  input.info(`Running ${shown}`);
  const vercel = vercelCommand();
  const ran = await input.machine.run(
    vercel.command,
    [...vercel.prefix, ...args],
    { interactive: true },
  );
  if (ran.code === 0) return true;
  input.info(
    `\`${shown}\` stopped with exit code ${ran.code}, so install ${integration.label} in the browser instead.`,
  );
  return false;
}

import type { PromptFn } from "../../../answers/prompt-fn.ts";
import { SetupError } from "../../../errors.ts";
import type { VercelTeam } from "./vercel-team.ts";

/** One team is used as is; several are picked by slug, or fail under --yes naming VERCEL_TEAM_ID. */
export async function chooseVercelTeam(
  teams: VercelTeam[],
  prompt: PromptFn,
  yes: boolean,
): Promise<VercelTeam> {
  const [only] = teams;
  if (teams.length === 1 && only !== undefined) return only;
  if (teams.length === 0)
    throw new SetupError({
      step: "vercel",
      userMessage: "Your Vercel account isn't in any team",
      why: "Botstack puts the project in a Vercel team, and Vercel lists none for this account.",
      fix: "Sign the Vercel CLI in to the account that should own the project (`npx vercel login`), or set VERCEL_TEAM_ID.",
    });
  if (yes)
    throw new SetupError({
      step: "vercel",
      userMessage: "Your Vercel account is in more than one team",
      why: `With --yes there is nobody to pick: ${teams.map((t) => t.slug).join(", ")}.`,
      fix: "Set VERCEL_TEAM_ID to the id of the team that should own the project.",
    });
  const slug = await prompt.select({
    message: "Which Vercel team should own the project?",
    options: teams.map((team) => ({ value: team.slug, label: team.slug })),
  });
  const chosen = teams.find((team) => team.slug === slug);
  if (chosen === undefined)
    throw new SetupError({
      step: "vercel",
      userMessage: `${slug} is not one of your Vercel teams`,
      why: "The choice did not match a team your account is in.",
      fix: "Pick a team from the list.",
    });
  return chosen;
}

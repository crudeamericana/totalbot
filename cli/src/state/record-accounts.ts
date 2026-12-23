import { SetupError } from "../errors.ts";
import { readState } from "./_utils/read-state.ts";
import { writeState } from "./_utils/write-state.ts";

/**
 * Saves the GitHub login and Vercel team the setup runs as (ids, never tokens), or checks them on a later run.
 * A different account would make a second repo or project, so it is a SetupError naming both. Does nothing before a setup is saved.
 */
export async function recordAccounts(
  dir: string,
  accounts: { githubLogin: string; vercelTeamId: string },
): Promise<void> {
  const state = await readState(dir, "signIn");
  if (state === undefined) return;
  const saved = state.accounts;
  if (saved === undefined) {
    await writeState(dir, { ...state, accounts });
    return;
  }
  const sameGithub =
    saved.githubLogin.toLowerCase() === accounts.githubLogin.toLowerCase();
  if (sameGithub && saved.vercelTeamId === accounts.vercelTeamId) return;
  throw new SetupError({
    step: "signIn",
    userMessage: sameGithub
      ? "You chose a different Vercel team than the one this setup started with"
      : "You signed in to a different GitHub account than the one this setup started with",
    why: sameGithub
      ? `The setup started in the Vercel team ${saved.vercelTeamId}, and this run signed in to ${accounts.vercelTeamId}. Continuing would make a second project there.`
      : `The setup started as ${saved.githubLogin}, and this run signed in as ${accounts.githubLogin}. Continuing would make a second repository.`,
    fix: sameGithub
      ? `Sign in with a Vercel token for team ${saved.vercelTeamId} (set VERCEL_TOKEN and VERCEL_TEAM_ID=${saved.vercelTeamId}).`
      : `Sign in as ${saved.githubLogin} (set GITHUB_TOKEN to a token of that account).`,
  });
}

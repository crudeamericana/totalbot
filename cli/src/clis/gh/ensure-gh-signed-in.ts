import type { PromptFn } from "../../answers/prompt-fn.ts";
import { SetupError } from "../../errors.ts";
import type { Machine } from "../machine.ts";
import { offerToRun } from "../offer-to-run.ts";
import {
  envTokenMissingScope,
  envTokenRejected,
  ghTokenVariable,
  unreachable,
} from "./gh-sign-in-errors.ts";
import { readGhAccount } from "./read-gh-account.ts";

const login = [
  "auth",
  "login",
  "--hostname",
  "github.com",
  "--web",
  "--git-protocol",
  "https",
  "--scopes",
  "repo",
];
const refresh = [
  "auth",
  "refresh",
  "--hostname",
  "github.com",
  "--scopes",
  "repo",
];
const signInShown = "gh auth login --scopes repo";
const refreshShown = "gh auth refresh --scopes repo";

/**
 * Makes sure gh is signed in to an account that can create and push private repositories, offering `gh auth login` or
 * `gh auth refresh` when it isn't. A token from GH_TOKEN or GITHUB_TOKEN is never replaced: a bad one is an error naming it.
 */
export async function ensureGhSignedIn(input: {
  machine: Machine;
  gh: string;
  prompt: PromptFn;
  yes: boolean;
  info: (message: string) => void;
}): Promise<{ login: string }> {
  const { machine, gh } = input;
  const fromEnv = ghTokenVariable(machine.env);

  async function runFix(args: string[], shown: string, failed: string) {
    input.info(`Running ${shown}`);
    const result = await machine.run(gh, args, { interactive: true });
    if (result.code !== 0)
      throw new SetupError({
        step: "signIn",
        userMessage: failed,
        why: `\`${shown}\` stopped with exit code ${result.code}.`,
        fix: `Run \`${shown}\` yourself and finish it in the browser.`,
      });
  }

  async function check(fixesLeft: number): Promise<{ login: string }> {
    const account = await readGhAccount(machine, gh);
    if (account.kind === "unreachable") throw unreachable(account.detail);
    if (fromEnv !== undefined && account.kind === "rejected")
      throw envTokenRejected(fromEnv);
    if (account.kind === "signedIn" && account.hasRepoScope)
      return { login: account.login };
    if (account.kind === "signedIn" && fromEnv !== undefined)
      throw envTokenMissingScope(fromEnv);

    const needsScope = account.kind === "signedIn";
    const shown = needsScope ? refreshShown : signInShown;
    const problem = needsScope
      ? {
          userMessage: `GitHub account ${account.login} hasn't given the GitHub CLI the \`repo\` scope`,
          why: "Without it, Botstack can't create your private repository or push to it.",
        }
      : {
          userMessage: "You're not signed in to the GitHub CLI",
          why: "Botstack creates your repository through the GitHub CLI, so it needs you signed in.",
        };
    if (input.yes || fixesLeft === 0)
      throw new SetupError({
        step: "signIn",
        ...problem,
        fix: `Run \`${shown}\`, or set GITHUB_TOKEN to a token with the \`repo\` scope.`,
      });
    const go = await offerToRun({
      prompt: input.prompt,
      question: `${problem.userMessage}. ${problem.why}`,
      runLabel: needsScope
        ? "Add the scope now (opens your browser)"
        : "Sign in now (opens your browser)",
      declineLabel: "Cancel setup",
    });
    if (!go)
      throw new SetupError({
        step: "signIn",
        ...problem,
        fix: `Run \`${shown}\`.`,
      });
    await runFix(
      needsScope ? refresh : login,
      shown,
      needsScope
        ? "The GitHub scope wasn't added"
        : "GitHub sign-in didn't finish",
    );
    return check(fixesLeft - 1);
  }

  return check(2);
}

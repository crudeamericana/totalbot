import type { PromptFn } from "../../answers/prompt-fn.ts";
import { ensureGh } from "../../clis/gh/ensure-gh.ts";
import { ensureGhSignedIn } from "../../clis/gh/ensure-gh-signed-in.ts";
import type { Machine } from "../../clis/machine.ts";

/** Makes sure the GitHub CLI is installed and signed in with the `repo` scope; returns the command that runs it and the login. */
export async function githubSignIn(input: {
  machine: Machine;
  prompt: PromptFn;
  yes: boolean;
  info: (message: string) => void;
}): Promise<{ gh: string; login: string }> {
  const gh = await ensureGh(input);
  const { login } = await ensureGhSignedIn({ ...input, gh });
  return { gh, login };
}

import type { PromptFn } from "../../answers/prompt-fn.ts";
import { SetupError } from "../../errors.ts";
import type { Machine } from "../machine.ts";
import { offerToRun } from "../offer-to-run.ts";
import { findGhInstaller, ghInstallLink } from "./gh-installers.ts";
import { locateGh } from "./locate-gh.ts";

const missing = "The GitHub CLI isn't installed";
const why =
  "Botstack uses the GitHub CLI (gh) to sign you in to GitHub and create your repository.";

/** The command for the GitHub CLI, offering to install it when it is missing. Under `yes` a missing gh is an error with the install command. */
export async function ensureGh(input: {
  machine: Machine;
  prompt: PromptFn;
  yes: boolean;
  info: (message: string) => void;
}): Promise<string> {
  const { machine } = input;
  const found = await locateGh(machine);
  if (found !== undefined) return found;

  const link = ghInstallLink(machine.platform);
  const installer = await findGhInstaller(machine);
  const fix =
    installer === undefined
      ? `Install it from ${link}.`
      : `Run \`${installer.shown}\`, or install it from ${link}.`;
  if (input.yes || installer === undefined)
    throw new SetupError({ step: "signIn", userMessage: missing, why, fix });

  const install = await offerToRun({
    prompt: input.prompt,
    question: `${why} It isn't installed. Install it now?`,
    runLabel: `Install it now (${installer.shown})`,
    declineLabel: "I'll install it myself",
  });
  if (!install)
    throw new SetupError({ step: "signIn", userMessage: missing, why, fix });

  input.info(`Running ${installer.shown}`);
  const result = await machine.run(installer.command, installer.args, {
    interactive: true,
  });
  if (result.code !== 0)
    throw new SetupError({
      step: "signIn",
      userMessage: "The GitHub CLI didn't install",
      why: `\`${installer.shown}\` stopped with exit code ${result.code}.`,
      fix: `Read its output above, then install it yourself from ${link}.`,
    });
  const installed = await locateGh(machine);
  if (installed !== undefined) return installed;
  throw new SetupError({
    step: "signIn",
    userMessage:
      "The GitHub CLI installed, but this terminal can't find it yet",
    why: "A terminal reads where programs live when it opens, so it doesn't see one installed after that.",
    fix: "Open a new terminal window.",
  });
}

import { z } from "zod";
import type { PromptFn } from "../../answers/prompt-fn.ts";
import { SetupError } from "../../errors.ts";
import { parseJson } from "../../http/_utils/parse-json.ts";
import type { Machine } from "../machine.ts";
import { vercelCommand } from "./vercel-command.ts";

const whoami = z.object({ username: z.string() });
const signedOut = /Logged out|login_required|vercel login/;

/**
 * Makes sure the Vercel CLI is signed in, offering `vercel login` (or `vercel signup` for someone without an account).
 * A token from VERCEL_TOKEN is never replaced: a bad one is an error naming it.
 */
export async function ensureVercelSignedIn(input: {
  machine: Machine;
  prompt: PromptFn;
  yes: boolean;
  info: (message: string) => void;
}): Promise<{ username: string }> {
  const { machine } = input;
  const vercel = vercelCommand();
  const fromEnv = (machine.env.VERCEL_TOKEN ?? "") !== "";

  async function check(fixesLeft: number): Promise<{ username: string }> {
    const result = await machine.run(
      vercel.command,
      [...vercel.prefix, "whoami", "--format", "json", "--non-interactive"],
      { timeoutMs: 60_000 },
    );
    const account = whoami.safeParse(parseJson(result.stdout.toString()));
    if (result.code === 0 && account.success)
      return { username: account.data.username };
    const output = `${result.stdout.toString()}\n${result.stderr}`;
    if (!signedOut.test(output))
      throw new SetupError({
        step: "signIn",
        userMessage: "Couldn't reach Vercel",
        why: "The Vercel CLI couldn't get an answer from Vercel.",
        fix: "Check your internet connection and https://www.vercel-status.com.",
        cause: new Error(output.trim()),
      });
    if (fromEnv)
      throw new SetupError({
        step: "signIn",
        userMessage: "Vercel didn't accept the token in VERCEL_TOKEN",
        why: "The Vercel CLI uses VERCEL_TOKEN while it is set, and that token is expired, revoked or mistyped.",
        fix: "Replace VERCEL_TOKEN with a working token, or unset it to use your Vercel CLI sign-in.",
      });
    const problem = {
      userMessage: "You're not signed in to Vercel",
      why: "Totalbot deploys your app with the Vercel CLI, so it needs you signed in.",
    };
    if (input.yes || fixesLeft === 0)
      throw new SetupError({
        step: "signIn",
        ...problem,
        fix: "Run `npx vercel login`, or set VERCEL_TOKEN.",
      });
    const choice = await input.prompt.select({
      message: `${problem.userMessage}. ${problem.why}`,
      options: [
        { value: "login", label: "Sign in now (opens your browser)" },
        { value: "signup", label: "Create a Vercel account" },
        { value: "cancel", label: "Cancel setup" },
      ],
    });
    if (choice === "cancel")
      throw new SetupError({
        step: "signIn",
        ...problem,
        fix: "Run `npx vercel login`.",
      });
    input.info(`Running vercel ${choice}`);
    const fixed = await machine.run(
      vercel.command,
      [...vercel.prefix, choice],
      { interactive: true },
    );
    if (fixed.code !== 0)
      throw new SetupError({
        step: "signIn",
        userMessage:
          choice === "login"
            ? "Vercel sign-in didn't finish"
            : "Vercel sign-up didn't finish",
        why: `\`vercel ${choice}\` stopped with exit code ${fixed.code}.`,
        fix: "Run `npx vercel login` yourself and finish it in the browser.",
      });
    return check(fixesLeft - 1);
  }

  return check(2);
}

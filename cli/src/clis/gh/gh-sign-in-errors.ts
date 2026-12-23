import { SetupError } from "../../errors.ts";

/** The environment variable gh is reading its token from, if any; gh prefers GH_TOKEN. */
export function ghTokenVariable(
  env: Record<string, string | undefined>,
): "GH_TOKEN" | "GITHUB_TOKEN" | undefined {
  if ((env.GH_TOKEN ?? "") !== "") return "GH_TOKEN";
  if ((env.GITHUB_TOKEN ?? "") !== "") return "GITHUB_TOKEN";
  return undefined;
}

export const envTokenRejected = (name: string) =>
  new SetupError({
    step: "signIn",
    userMessage: `GitHub didn't accept the token in ${name}`,
    why: `The GitHub CLI uses ${name} while it is set, and that token is expired, revoked or mistyped.`,
    fix: `Replace ${name} with a working token, or unset it to use your GitHub CLI sign-in.`,
  });

export const envTokenMissingScope = (name: string) =>
  new SetupError({
    step: "signIn",
    userMessage: `The token in ${name} can't create private repositories`,
    why: `It needs the \`repo\` scope (or, for a fine-grained token, access to your repositories).`,
    fix: `Replace ${name} with a token that has the \`repo\` scope, or unset it to use your GitHub CLI sign-in.`,
  });

export const unreachable = (detail: string) =>
  new SetupError({
    step: "signIn",
    userMessage: "Couldn't reach GitHub",
    why: "The GitHub CLI couldn't get an answer from GitHub.",
    fix: "Check your internet connection and https://www.githubstatus.com.",
    cause: new Error(detail),
  });

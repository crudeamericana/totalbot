import { HttpStatusError } from "../../../http/errors.ts";

/**
 * Vercel's docs list no error codes for project create, so this matches the code or message Vercel is known to send when it cannot link the repo
 * (`invalid_git_repo`, `repo_not_found`, `github_app_not_installed`, or a message about the GitHub app / repository access / a missing GitHub login connection).
 */
const codes = [
  "invalid_git_repo",
  "repo_not_found",
  "git_repo_not_found",
  "github_app_not_installed",
  "install_github_app",
];
const messagePattern =
  /(install|github app|access to the repository|repository.*not found|failed to link|failed to connect|login connection)/i;

export function isGithubAppMissing(error: Error): boolean {
  if (!(error instanceof HttpStatusError)) return false;
  if (![400, 403, 404].includes(error.status)) return false;
  const found = codes.find((code) => error.body.includes(code));
  return found !== undefined || messagePattern.test(error.body);
}

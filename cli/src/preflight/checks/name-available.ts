import { z } from "zod";
import { HttpStatusError } from "../../http/errors.ts";
import { request } from "../../http/request.ts";
import { services, type Service } from "../../http/service.ts";
import type { SetupState } from "../../state/setup-state.ts";
import type { PreflightProblem } from "../preflight-problem.ts";

const pickAnother = "Pick another project name.";
const pickAnotherRepo =
  "Pick another name (set BOTSTACK_GITHUB_REPO to change only the repository name).";

async function exists(
  lookup: Promise<unknown>,
  name: string,
  service: Service,
): Promise<boolean | PreflightProblem> {
  try {
    await lookup;
    return true;
  } catch (error) {
    if (error instanceof HttpStatusError && error.status === 404) return false;
    return {
      what: `Couldn't check whether ${name} is free on ${services[service].label}`,
      fix: `Check your internet connection and ${services[service].statusPage}.`,
    };
  }
}

/** A name that setup state already records is ours, not taken. */
export async function checkNamesAvailable(input: {
  projectName: string | undefined;
  githubOwner: string | undefined;
  githubRepo: string | undefined;
  vercelTeamId: string;
  state: SetupState | undefined;
}): Promise<PreflightProblem[]> {
  const { projectName, githubOwner, vercelTeamId, state } = input;
  if (projectName === undefined) return [];
  const repoName = input.githubRepo ?? projectName;
  const ours = (kind: "githubRepo" | "vercelProject", name: string) =>
    state?.resources.some((r) => r.kind === kind && r.name === name) === true;
  const problems: PreflightProblem[] = [];

  if (
    githubOwner !== undefined &&
    !ours("githubRepo", repoName) &&
    !ours("githubRepo", `${githubOwner}/${repoName}`)
  ) {
    const found = await exists(
      request("github", {
        method: "GET",
        path: `/repos/${encodeURIComponent(githubOwner)}/${encodeURIComponent(repoName)}`,
        schema: z.object({ full_name: z.string() }),
        step: "preflight",
        timeoutMs: 5000,
        attempts: 1,
      }),
      repoName,
      "github",
    );
    if (found === true) {
      problems.push({
        what: `A repository named ${repoName} already exists on GitHub`,
        fix: input.githubRepo === undefined ? pickAnother : pickAnotherRepo,
      });
    } else if (found !== false) problems.push(found);
  }

  if (!ours("vercelProject", projectName)) {
    const team = `?teamId=${encodeURIComponent(vercelTeamId)}`;
    const found = await exists(
      request("vercel", {
        method: "GET",
        path: `/v9/projects/${encodeURIComponent(projectName)}${team}`,
        schema: z.object({ name: z.string() }),
        step: "preflight",
        timeoutMs: 5000,
        attempts: 1,
      }),
      projectName,
      "vercel",
    );
    if (found === true) {
      problems.push({
        what: `A project named ${projectName} already exists on Vercel`,
        fix: pickAnother,
      });
    } else if (found !== false) problems.push(found);
  }
  return problems;
}

import { SetupError } from "../../errors.ts";
import { HttpStatusError } from "../../http/errors.ts";
import { isGithubAppMissing } from "../vercel/_utils/is-github-app-missing.ts";
import {
  vercelGithubInstallLink,
  vercelLoginConnectionsLink,
} from "../vercel/_utils/vercel-links.ts";
import { request } from "../../http/request.ts";
import type { RunLog } from "../../output/run-log.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../state/setup-state.ts";
import { deploymentSchema } from "./_utils/deployment-schema.ts";
import { findRunningDeployment } from "./_utils/find-running-deployment.ts";
import { readDeployment } from "./_utils/read-deployment.ts";

const pollIntervalMs = 5_000;
const maxPolls = (15 * 60_000) / pollIntervalMs;

/** Creates the first production deployment from `main` (or, unless `forceNew`, reuses one a resume finds still running, if it was created no earlier than `notBefore`: a build older than the project's environment has stale values), then polls every 5 seconds until READY, ERROR or CANCELED, for at most 15 minutes. A failed or stuck deployment throws a SetupError with its Vercel link; Vercel's own error text is never shown, only logged under `verbose`. */
export async function deploy(input: {
  dir: string;
  teamId: string;
  teamSlug: string;
  projectName: string;
  projectId: string;
  repoId: number;
  productionUrl: string;
  notBefore?: number;
  forceNew?: boolean;
  verbose?: boolean;
  log?: Pick<RunLog, "write"> & { info?: (message: string) => void };
}): Promise<{ deploymentId: string; url: string }> {
  const { dir, teamId, projectName } = input;
  const isFailed = (state: string) =>
    state === "ERROR" || state === "CANCELED" || state === "DELETED";

  const state = await loadSetupState(dir, "deploy");
  const recordedId = state?.resources.find(
    (r) => r.kind === "deployment" && r.name === projectName,
  )?.id;
  const recorded =
    recordedId === undefined || input.forceNew
      ? undefined
      : await readDeployment({ teamId, deploymentId: recordedId });
  const isCurrent = (createdAt: number | null | undefined) =>
    input.notBefore === undefined ||
    createdAt == null ||
    createdAt >= input.notBefore;
  const reusable = input.forceNew
    ? undefined
    : recorded !== undefined &&
        !isFailed(recorded.readyState) &&
        isCurrent(recorded.createdAt)
      ? recorded
      : await findRunningDeployment({
          teamId,
          projectId: input.projectId,
          notBefore: input.notBefore,
        });

  await recordIntent(dir, "deploy", "deployment", projectName);
  const current =
    reusable ??
    (await request("vercel", {
      method: "POST",
      path: `/v13/deployments?teamId=${encodeURIComponent(teamId)}`,
      body: {
        name: projectName,
        project: input.projectId,
        target: "production",
        gitSource: { type: "github", repoId: input.repoId, ref: "main" },
      },
      schema: deploymentSchema,
      step: "deploy",
      attempts: 1,
    }).catch((error: Error) => {
      if (isGithubAppMissing(error))
        throw new SetupError({
          step: "deploy",
          userMessage: "Vercel can no longer read the repository",
          why: "The Vercel GitHub app was removed or lost access to the repository, or the GitHub account was disconnected from your Vercel login.",
          fix: `Give the Vercel GitHub app access to the repository at ${vercelGithubInstallLink}, or reconnect GitHub at ${vercelLoginConnectionsLink}.`,
          cause: error,
        });
      if (error instanceof HttpStatusError)
        throw new SetupError({
          step: "deploy",
          userMessage: "Vercel would not start the first deployment",
          why: `Vercel answered with status ${error.status}.`,
          fix: "Check that the Vercel GitHub app can read the repository and that your Vercel account can deploy this project. Run with --verbose to see Vercel's answer.",
          cause: error,
        });
      throw error;
    }));
  await recordCreated(
    dir,
    "deploy",
    "deployment",
    projectName,
    current.id,
    input.productionUrl,
  );

  const link = `https://vercel.com/${input.teamSlug}/${projectName}/${current.id}`;
  const failure = (userMessage: string, why: string) =>
    new SetupError({
      step: "deploy",
      userMessage,
      why,
      fix: `Open ${link} to read the build log, fix the cause.`,
    });

  const pollsPerMinute = 60_000 / pollIntervalMs;
  const progress = { shown: "" };
  input.log?.info?.(
    `Deploying to Vercel. The build takes a few minutes; follow it at ${link}`,
  );

  async function poll(latest: { readyState: string }, polls: number) {
    const shown = latest.readyState.toLowerCase();
    if (shown !== progress.shown) input.log?.info?.(`Vercel build: ${shown}`);
    else if (polls % pollsPerMinute === 0)
      input.log?.info?.(`Still ${shown} (${polls / pollsPerMinute} min)`);
    progress.shown = shown;
    if (latest.readyState === "READY") return;
    if (isFailed(latest.readyState)) {
      if (input.verbose)
        input.log?.write(
          `Deployment ${current.id} ended as ${latest.readyState}`,
        );
      throw failure(
        latest.readyState === "ERROR"
          ? "The first deployment failed"
          : "The first deployment was canceled or deleted",
        `Vercel reported the deployment as ${latest.readyState}.`,
      );
    }
    if (polls >= maxPolls)
      throw failure(
        "The first deployment is taking too long",
        "It had not finished after 15 minutes.",
      );
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    const next = await readDeployment({
      teamId,
      deploymentId: current.id,
    });
    if (next === undefined)
      throw failure(
        "Vercel no longer has the deployment",
        "Vercel answered that the deployment does not exist.",
      );
    return poll(next, polls + 1);
  }

  await poll(current, 0);
  return { deploymentId: current.id, url: input.productionUrl };
}

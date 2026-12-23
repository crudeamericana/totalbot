import { SetupError } from "../../errors.ts";
import { HttpStatusError } from "../../http/errors.ts";
import { openBrowser } from "../../output/open-browser.ts";
import { pollUntil } from "../stores/_utils/poll-until.ts";
import { request } from "../../http/request.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../state/setup-state.ts";
import { isGithubAppMissing } from "./_utils/is-github-app-missing.ts";
import { vercelProjectSchema } from "./_utils/vercel-project-schema.ts";
import {
  vercelGithubInstallLink,
  vercelLoginConnectionsLink,
} from "./_utils/vercel-links.ts";
import { readProductionDomain } from "./read-production-domain.ts";

const fiveMinutesMs = 5 * 60 * 1000;

/**
 * Finds this run's project by name (reusing it if setup state says it is ours and it links the same repo) or creates it, recording intent before the create and the id after.
 * When Vercel can't read the repo (no GitHub app, or no GitHub login connection) it opens the app's install page and retries until the link works or the wait runs out.
 * The production URL is the domain Vercel assigned; until Vercel lists one it is the `<name>.vercel.app` guess, marked unconfirmed so the deploy step checks it.
 */
export async function ensureVercelProject(input: {
  dir: string;
  teamId: string;
  name: string;
  repoFullName: string;
  log: { info(message: string): void };
  open?: (url: string) => void;
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
}): Promise<{
  id: string;
  productionUrl: string;
  productionUrlConfirmed: boolean;
}> {
  const { dir, teamId, name, repoFullName } = input;
  const team = `teamId=${encodeURIComponent(teamId)}`;
  const notOurs = (why: string) =>
    new SetupError({
      step: "vercel",
      userMessage: `A Vercel project named ${name} already exists and Botstack didn't create it`,
      why,
      fix: "Start a new setup with a different project name (set BOTSTACK_PROJECT_NAME).",
      nextCommand: "create",
    });
  const withProductionUrl = async (projectId: string) => {
    const domain = await readProductionDomain({
      teamId,
      projectId,
      step: "vercel",
    });
    return {
      id: projectId,
      productionUrl: `https://${domain ?? `${name}.vercel.app`}`,
      productionUrlConfirmed: domain !== undefined,
    };
  };

  const appMissingFix = `Install the Vercel GitHub app at ${vercelGithubInstallLink} on the account that owns ${repoFullName} and give it access to that repository. If it is installed already, connect that GitHub account to your Vercel login at ${vercelLoginConnectionsLink}.`;
  const lastRefusal: { error?: Error } = {};
  const linkProject = (projectId: string) =>
    request("vercel", {
      method: "POST",
      path: `/v9/projects/${encodeURIComponent(projectId)}/link?${team}`,
      body: { type: "github", repo: repoFullName },
      schema: vercelProjectSchema,
      step: "vercel",
      attempts: 1,
    }).then(
      () => projectId,
      (error: Error) => {
        if (isGithubAppMissing(error)) {
          lastRefusal.error = error;
          return undefined;
        }
        if (error instanceof HttpStatusError)
          throw new SetupError({
            step: "vercel",
            userMessage: `Vercel would not link the project ${name} to ${repoFullName}`,
            why: `Vercel answered with status ${error.status}.`,
            fix: `Link ${name} to ${repoFullName} in its Vercel Git settings. Run with --verbose to see Vercel's answer.`,
            cause: error,
          });
        throw error;
      },
    );

  /** One try at a project linked to the repo; undefined means Vercel can't reach the repo yet (the GitHub app is missing), which nothing was created for. */
  const attempt = async (): Promise<string | undefined> => {
    const state = await loadSetupState(dir, "vercel");
    const record = state?.resources.find(
      (r) => r.kind === "vercelProject" && r.name === name,
    );
    const existing = await request("vercel", {
      method: "GET",
      path: `/v9/projects/${encodeURIComponent(name)}?${team}`,
      schema: vercelProjectSchema,
      step: "vercel",
    }).catch((error: Error) => {
      if (error instanceof HttpStatusError && error.status === 404)
        return undefined;
      throw error;
    });

    if (existing !== undefined) {
      const sameId = record?.status === "created" && record.id === existing.id;
      if (!sameId && record?.status !== "intended")
        throw notOurs(
          "It isn't in this project's setup record, and Botstack never links a project it didn't create.",
        );
      if (!sameId)
        await recordCreated(dir, "vercel", "vercelProject", name, existing.id);
      const linked =
        existing.link?.org && existing.link.repo
          ? `${existing.link.org}/${existing.link.repo}`
          : undefined;
      if (linked === undefined) return linkProject(existing.id);
      if (linked.toLowerCase() !== repoFullName.toLowerCase())
        throw new SetupError({
          step: "vercel",
          userMessage: `The Vercel project ${name} is linked to ${linked}, not ${repoFullName}`,
          why: "Botstack does not relink a project silently, since that would redirect another repository's deploys.",
          fix: `Link ${name} to ${repoFullName} in its Vercel Git settings, or start a new setup with a different project name.`,
        });
      return existing.id;
    }

    if (record?.status === "created")
      throw new SetupError({
        step: "vercel",
        userMessage: `The Vercel project ${name} is gone`,
        why: "Setup recorded it as created, but Vercel no longer has it in this team, so Botstack won't silently make another.",
        fix: "Check that you chose the Vercel team that owns it, or start a new setup with another project name.",
      });
    await recordIntent(dir, "vercel", "vercelProject", name);
    const created = await request("vercel", {
      method: "POST",
      path: `/v11/projects?${team}`,
      body: {
        name,
        framework: "nextjs",
        gitRepository: { type: "github", repo: repoFullName },
      },
      schema: vercelProjectSchema,
      step: "vercel",
      attempts: 1,
    }).catch((error: Error) => {
      if (error instanceof HttpStatusError && error.status === 409)
        throw notOurs("Vercel reports that the name is already taken.");
      if (isGithubAppMissing(error)) {
        lastRefusal.error = error;
        return undefined;
      }
      if (error instanceof HttpStatusError)
        throw new SetupError({
          step: "vercel",
          userMessage: `Vercel would not create the project ${name}`,
          why: `Vercel answered with status ${error.status}.`,
          fix: `Check that your Vercel account can create projects in this team. ${appMissingFix} Run with --verbose to see Vercel's answer.`,
          cause: error,
        });
      throw error;
    });
    if (created === undefined) return undefined;
    await recordCreated(dir, "vercel", "vercelProject", name, created.id);
    return created.id;
  };

  const prompted = { opened: false };
  const pollTimeoutMs = input.pollTimeoutMs ?? fiveMinutesMs;
  const projectId = await pollUntil(
    async () => {
      const found = await attempt();
      if (found === undefined && !prompted.opened) {
        prompted.opened = true;
        input.log.info(
          `Vercel can't read ${repoFullName} yet. Install the Vercel GitHub app and give it access to that repository: ${vercelGithubInstallLink}`,
        );
        (input.open ?? openBrowser)(vercelGithubInstallLink);
      }
      return found;
    },
    { intervalMs: input.pollIntervalMs ?? 3000, timeoutMs: pollTimeoutMs },
  );
  if (projectId === undefined)
    throw new SetupError({
      step: "vercel",
      userMessage: `Vercel could not link the project to ${repoFullName}`,
      why: `The Vercel GitHub app is not installed on that account, has no access to the repository, or the GitHub account isn't connected to your Vercel login, and that didn't change in ${pollTimeoutMs / 1000} seconds.`,
      fix: `${appMissingFix} Run with --verbose to see Vercel's answer.`,
      cause: lastRefusal.error,
    });
  return withProductionUrl(projectId);
}

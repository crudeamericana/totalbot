import { resolve } from "node:path";
import type { Answers } from "./answers/answers-schema.ts";
import { loadAnswers } from "./answers/load-answers.ts";
import { restoreAnswers } from "./answers/restore-answers.ts";
import { toPublicAnswers } from "./answers/to-public-answers.ts";
import { botstackIssuesUrl, SetupError, type SetupStep } from "./errors.ts";
import { realMachine } from "./clis/machine.ts";
import { checkNamesAvailable } from "./preflight/checks/name-available.ts";
import { runPreflight } from "./preflight/preflight.ts";
import type { SetupContext, StepLog, StepTable } from "./setup-context.ts";
import { markRedeployNeeded } from "./state/mark-redeploy-needed.ts";
import { recordAccounts } from "./state/record-accounts.ts";
import {
  loadSetupState,
  recordTemplateRef,
  saveAnswers,
} from "./state/setup-state.ts";
import type { ChannelContext } from "./steps/channels/channel-setup.ts";
import { download } from "./steps/download/download.ts";
import { readDeployedUrl } from "./steps/deploy/read-deployed-url.ts";
import { runDeployStep } from "./steps/deploy/run-deploy-step.ts";
import { buildProjectEnv, setProjectEnv } from "./steps/env/project-env.ts";
import { readProjectEnv } from "./steps/env/read-project-env.ts";
import { ensureGithubRepo } from "./steps/github/github-repo.ts";
import { githubSignIn } from "./steps/github/github-sign-in.ts";
import { pushTemplate } from "./steps/github/push-template.ts";
import { channelSetups } from "./steps/channels/channels.ts";
import { connectChannels } from "./steps/channels/connect-channels.ts";
import { readChannelEnvNames } from "./steps/channels/_utils/read-channel-env-names.ts";
import { provisionChannels } from "./steps/channels/provision-channels.ts";
import { restorePickedChannels } from "./steps/channels/restore-picked-channels.ts";
import { readChannelEnv } from "./steps/channels/_utils/read-channel-env.ts";
import { collectKeys, setupKeys } from "./steps/keys/keys.ts";
import { migrate } from "./steps/migrate/migrate.ts";
import { runPrune } from "./steps/prune/run-prune.ts";
import { acceptIntegrationTerms } from "./steps/stores/_utils/accept-integration-terms.ts";
import { ensureStores } from "./steps/stores/stores.ts";
import { ensureVercelProject } from "./steps/vercel/vercel-project.ts";
import { vercelSignIn } from "./steps/vercel/vercel-sign-in.ts";

/** A value an earlier step should have filled in; its absence is a bug in the step order, not a user problem. */
function earlier<Value>(value: Value | undefined, step: SetupStep): Value {
  if (value === undefined)
    throw new SetupError({
      step,
      userMessage: `The ${step} step did not leave what the next step needs`,
      why: "A step ran before the step that produces its input, which is a bug in create-botstack.",
      fix: `Report it at ${botstackIssuesUrl}.`,
    });
  return value;
}

/** What a channel's setup reads: the machine, the prompts and the Vercel project, as the earlier steps left them. */
function channelContext(ctx: SetupContext): ChannelContext {
  const vercel = earlier(ctx.vercel, "vercel");
  return {
    dir: earlier(ctx.dir, "preflight"),
    machine: { ...realMachine, env: ctx.env },
    prompt: ctx.prompt,
    yes: ctx.args.yes,
    env: ctx.env,
    projectName: earlier(ctx.answers, "preflight").projectName,
    vercel: {
      teamId: vercel.teamId,
      teamSlug: vercel.teamSlug,
      projectId: vercel.projectId,
      productionUrl: vercel.productionUrl,
    },
    existingEnv: ctx.channelExistingEnv,
    existingEnvNames: ctx.channelExistingEnvNames,
    log: earlier<StepLog>(ctx.log, "preflight"),
    saveEnv: async (env) => {
      const { changed } = await setProjectEnv({
        dir: earlier(ctx.dir, "preflight"),
        teamId: vercel.teamId,
        projectId: vercel.projectId,
        env,
        log: earlier<StepLog>(ctx.log, "preflight"),
        completesStep: false,
      });
      if (!changed)
        throw new SetupError({
          step: "channels",
          userMessage: `Vercel kept the old ${Object.keys(env).join(", ")}`,
          why: "A variable of that name already exists and setup can't overwrite it (it is sensitive, which Vercel never lets anyone read back).",
          fix: `Delete ${Object.keys(env).join(", ")} in the Vercel project's settings.`,
        });
    },
  };
}

/** Writes values the person just entered to the Vercel project at once, as the env step stores them, so a run that stops before env finds them there instead of asking again. */
async function keepOnVercel(
  ctx: SetupContext,
  env: Record<string, string>,
): Promise<void> {
  const vercel = earlier(ctx.vercel, "vercel");
  const dir = earlier(ctx.dir, "preflight");
  const { changed } = await setProjectEnv({
    dir,
    teamId: vercel.teamId,
    projectId: vercel.projectId,
    env,
    log: earlier<StepLog>(ctx.log, "preflight"),
    completesStep: false,
  });
  if (!changed) return;
  ctx.stale = true;
  await markRedeployNeeded(dir);
}

/** The real setup steps. Each reads what earlier steps left on the context and is safe to run again, which is how `resume` recomputes values that are never saved. */
export const defaultSteps: StepTable = {
  async preflight(ctx) {
    const resumed =
      ctx.args.command === "resume" || ctx.args.command === "continue"
        ? earlier(
            await loadSetupState(earlier(ctx.dir, "preflight"), "preflight"),
            "preflight",
          )
        : undefined;
    const restored =
      resumed === undefined
        ? undefined
        : restoreAnswers({ state: resumed, env: ctx.env });
    const answers: Answers = await loadAnswers({
      args: ctx.args,
      env: ctx.env,
      prompt: ctx.prompt,
      recorded: restored,
    });
    if (resumed !== undefined)
      await saveAnswers(
        earlier(ctx.dir, "preflight"),
        toPublicAnswers(answers),
      );
    ctx.answers = answers;
    ctx.dir ??= resolve(ctx.cwd, answers.projectName);
    if (
      resumed === undefined &&
      (await loadSetupState(ctx.dir, "preflight")) !== undefined
    )
      throw new SetupError({
        step: "preflight",
        userMessage: `A setup is already in progress in ${ctx.dir}`,
        why: "Starting over would replace its saved answers while its repository, project and stores stay.",
        fix: `Continue it from that folder (cd ${ctx.dir}), or pick another project name or folder for a new bot.`,
        nextCommand: "resume",
      });
    const problems = await runPreflight({ dir: ctx.dir });
    if (problems.length > 0)
      throw new SetupError({
        step: "preflight",
        userMessage:
          problems.length === 1
            ? (problems[0]?.what ?? "Setup can't start")
            : `Setup can't start: ${problems.length} problems`,
        why: problems.map((p) => p.what).join("; "),
        fix: problems.map((p) => p.fix).join(" "),
      });
    if (ctx.log === undefined) ctx.openLog(ctx.dir);
  },

  async signIn(ctx) {
    const dir = earlier(ctx.dir, "preflight");
    const answers = earlier(ctx.answers, "preflight");
    const log = earlier<StepLog>(ctx.log, "preflight");
    const machine = { ...realMachine, env: ctx.env };
    const signInInput = {
      machine,
      prompt: ctx.prompt,
      yes: ctx.args.yes,
      info: (message: string) => ctx.info(message),
    };
    const github = await githubSignIn(signInInput);
    const saved = await loadSetupState(dir, "signIn");
    const vercel = await vercelSignIn({
      ...signInInput,
      log,
      savedTeamId: saved?.accounts?.vercelTeamId,
    });
    await recordAccounts(dir, {
      githubLogin: github.login,
      vercelTeamId: vercel.teamId,
    });
    const problems = await checkNamesAvailable({
      projectName: answers.projectName,
      githubOwner: answers.githubOwner ?? github.login,
      githubRepo: answers.githubRepo,
      vercelTeamId: vercel.teamId,
      state: await loadSetupState(dir, "signIn"),
    });
    if (problems.length > 0)
      throw new SetupError({
        step: "signIn",
        userMessage:
          problems.length === 1
            ? (problems[0]?.what ?? "Setup can't start")
            : `Setup can't start: ${problems.length} problems`,
        why: problems.map((p) => p.what).join("; "),
        fix: problems.map((p) => p.fix).join(" "),
      });
    ctx.signIn = {
      github: { gh: github.gh, login: github.login },
      vercel,
    };
  },

  async answers(ctx) {
    const dir = earlier(ctx.dir, "preflight");
    const signIn = earlier(ctx.signIn, "signIn");
    await saveAnswers(dir, toPublicAnswers(earlier(ctx.answers, "preflight")));
    await recordAccounts(dir, {
      githubLogin: signIn.github.login,
      vercelTeamId: signIn.vercel.teamId,
    });
  },

  async download(ctx) {
    await download({
      template: ctx.template,
      dir: earlier(ctx.dir, "preflight"),
    });
    await recordTemplateRef(earlier(ctx.dir, "preflight"), ctx.template);
  },

  async prune(ctx) {
    await runPrune(
      earlier(ctx.dir, "preflight"),
      earlier(ctx.answers, "preflight").selection,
    );
  },

  async github(ctx) {
    const dir = earlier(ctx.dir, "preflight");
    const answers = earlier(ctx.answers, "preflight");
    const signIn = earlier(ctx.signIn, "signIn").github;
    const repo = await ensureGithubRepo({
      dir,
      owner: answers.githubOwner,
      name: answers.githubRepo ?? answers.projectName,
    });
    await pushTemplate({ dir, cloneUrl: repo.cloneUrl, gh: signIn.gh });
    ctx.github = {
      repoId: repo.id,
      repoFullName: repo.fullName,
    };
  },

  async vercel(ctx) {
    const answers = earlier(ctx.answers, "preflight");
    const session = earlier(ctx.signIn, "signIn").vercel;
    const dir = earlier(ctx.dir, "preflight");
    const project = await ensureVercelProject({
      dir,
      teamId: session.teamId,
      name: answers.projectName,
      repoFullName: earlier(ctx.github, "github").repoFullName,
      log: earlier<StepLog>(ctx.log, "preflight"),
    });
    // A bot deployed for an address that is no longer the project's (its first deploy guessed `<name>.vercel.app`) needs env, deploy and webhooks redone.
    const deployedUrl = project.productionUrlConfirmed
      ? await readDeployedUrl({ dir, projectName: answers.projectName })
      : undefined;
    if (deployedUrl !== undefined && deployedUrl !== project.productionUrl) {
      ctx.info(
        `The bot was deployed for ${deployedUrl}, but its address is ${project.productionUrl}. Setup will redeploy it there and move its webhooks.`,
      );
      ctx.stale = true;
    }
    ctx.vercel = {
      teamId: session.teamId,
      teamSlug: session.teamSlug,
      plan: session.plan,
      projectId: project.id,
      productionUrl: project.productionUrl,
      productionUrlConfirmed: project.productionUrlConfirmed,
    };
  },

  async stores(ctx) {
    const vercel = earlier(ctx.vercel, "vercel");
    const machine = { ...realMachine, env: ctx.env };
    ctx.stores = await ensureStores({
      dir: earlier(ctx.dir, "preflight"),
      answers: earlier(ctx.answers, "preflight"),
      freeOnly: ctx.env.ZIPBOT_FREE_SETUP === "1",
      confirmExistingFree: async (label, name) =>
        !ctx.args.yes &&
        (await ctx.prompt.select({
          message: `Check ${label} store ${name} in Vercel. Is it still on its no-billing Free plan?`,
          options: [
            { value: "stop", label: "Stop; I need to check" },
            { value: "free", label: "Yes, confirmed Free with no card" },
          ],
        })) === "free",
      vercel: {
        teamId: vercel.teamId,
        teamSlug: vercel.teamSlug,
        projectId: vercel.projectId,
      },
      log: earlier<StepLog>(ctx.log, "preflight"),
      acceptTerms: (integration) =>
        acceptIntegrationTerms({
          machine,
          prompt: ctx.prompt,
          yes: ctx.args.yes,
          integration,
          teamSlug: vercel.teamSlug,
          info: (message: string) => ctx.info(message),
        }),
    });
  },

  async keys(ctx) {
    const vercel = earlier(ctx.vercel, "vercel");
    const log = earlier<StepLog>(ctx.log, "preflight");
    const saved = await readProjectEnv({
      teamId: vercel.teamId,
      projectId: vercel.projectId,
      names: setupKeys.map((key) => key.env),
      log,
    });
    ctx.keys = await collectKeys({
      env: ctx.env,
      saved,
      prompt: ctx.prompt,
      log,
      yes: ctx.args.yes,
      allowSkipComposio: !earlier(
        ctx.answers,
        "preflight",
      ).selection.channels.includes("slack"),
    });
    // Optional BYOK uses the official AI Gateway key, not a consumer subscription.
    const gatewayKey = ctx.env.AI_GATEWAY_API_KEY?.trim();
    if (gatewayKey) {
      log.registerSecret(gatewayKey);
      ctx.keys.AI_GATEWAY_API_KEY = gatewayKey;
    }
    await keepOnVercel(ctx, ctx.keys);
  },

  async channels(ctx) {
    const vercel = earlier(ctx.vercel, "vercel");
    const log = earlier<StepLog>(ctx.log, "preflight");
    const channels = earlier(ctx.answers, "preflight").selection.channels;
    await restorePickedChannels({
      dir: earlier(ctx.dir, "preflight"),
      channels,
      template: ctx.template,
      machine: { ...realMachine, env: ctx.env },
      gh: earlier(ctx.signIn, "signIn").github.gh,
      log,
      markStale: () => {
        ctx.stale = true;
      },
    });
    ctx.channelExistingEnv = await readChannelEnv({
      channels,
      setups: channelSetups,
      teamId: vercel.teamId,
      projectId: vercel.projectId,
      log,
    });
    ctx.channelExistingEnvNames = await readChannelEnvNames({
      channels,
      setups: channelSetups,
      teamId: vercel.teamId,
      projectId: vercel.projectId,
    });
    const provisioned = await provisionChannels({
      channels,
      setups: channelSetups,
      context: channelContext(ctx),
      keep: (env) => keepOnVercel(ctx, env),
    });
    ctx.channelEnv = provisioned.env;
    if (provisioned.changed) ctx.stale = true;
  },

  async env(ctx) {
    const vercel = earlier(ctx.vercel, "vercel");
    const forced = ctx.stale;
    const { changed } = await setProjectEnv({
      dir: earlier(ctx.dir, "preflight"),
      teamId: vercel.teamId,
      projectId: vercel.projectId,
      env: buildProjectEnv({
        answers: earlier(ctx.answers, "preflight"),
        stores: forced
          ? (ctx.stores ?? { projectEnv: {} })
          : earlier(ctx.stores, "stores"),
        keys: forced ? (ctx.keys ?? {}) : earlier(ctx.keys, "keys"),
        channelEnv: ctx.channelEnv,
        productionUrl: vercel.productionUrl,
      }),
      log: earlier<StepLog>(ctx.log, "preflight"),
    });
    if (changed) ctx.stale = true;
  },

  async migrate(ctx) {
    const { migrationUrl } = earlier(ctx.stores, "stores");
    if (migrationUrl === undefined) {
      ctx.info("The Neon database is migrated by the Vercel build.");
      return;
    }
    await migrate({
      dir: earlier(ctx.dir, "preflight"),
      databaseUrl: migrationUrl,
      log: earlier<StepLog>(ctx.log, "preflight"),
      verbose: ctx.args.verbose,
    });
  },

  async deploy(ctx) {
    const vercel = earlier(ctx.vercel, "vercel");
    const deployed = await runDeployStep({
      dir: earlier(ctx.dir, "preflight"),
      teamId: vercel.teamId,
      teamSlug: vercel.teamSlug,
      projectName: earlier(ctx.answers, "preflight").projectName,
      projectId: vercel.projectId,
      repoId: earlier(ctx.github, "github").repoId,
      productionUrl: vercel.productionUrl,
      productionUrlConfirmed: vercel.productionUrlConfirmed,
      forceNew: ctx.stale,
      verbose: ctx.args.verbose,
      plan: vercel.plan,
      log: earlier<StepLog>(ctx.log, "preflight"),
    });
    ctx.vercel = { ...vercel, productionUrl: deployed.url };
  },

  async webhooks(ctx) {
    await connectChannels({
      channels: earlier(ctx.answers, "preflight").selection.channels,
      setups: channelSetups,
      context: {
        ...channelContext(ctx),
        existingEnv: { ...ctx.channelExistingEnv, ...ctx.channelEnv },
      },
    });
  },
};

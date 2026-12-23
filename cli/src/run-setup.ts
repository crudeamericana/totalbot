import { resolve } from "node:path";
import type { Env } from "./answers/_utils/raw-answers.ts";
import type { CliArgs } from "./answers/parse-args.ts";
import type { PromptFn } from "./answers/prompt-fn.ts";
import { cliVersion } from "./cli-version.ts";
import { defaultSteps } from "./default-steps.ts";
import {
  botstackIssuesUrl,
  SetupError,
  setupSteps,
  type SetupStep,
} from "./errors.ts";
import { createRunLog } from "./output/run-log.ts";
import {
  NothingToResumeError,
  StoppedForTestError,
} from "./run-setup.errors.ts";
import type { SetupContext, StepTable } from "./setup-context.ts";
import { clearRedeployNeeded } from "./state/clear-redeploy-needed.ts";
import { markRedeployNeeded } from "./state/mark-redeploy-needed.ts";
import { completeStep, loadSetupState } from "./state/setup-state.ts";

/** Which later steps read each step's return value. A completed step is skipped unless one of these still has to run. */
const consumers: Partial<Record<SetupStep, SetupStep[]>> = {
  signIn: ["download", "github", "vercel"],
  github: ["vercel"],
  vercel: ["stores", "env", "deploy"],
  stores: ["env", "migrate"],
  keys: ["env"],
};

/** A completed env and deploy run again when `ctx.stale` is set (a channel provisioned something new, or the production address moved since the last deploy, in this run or one that stopped before deploying). vercel is never skipped: it supplies the production URL the run ends by printing. preflight and signIn are never recorded: they check the machine and the accounts each time, restore the answers and supply the tokens. */
const alwaysRun: SetupStep[] = [
  "preflight",
  "signIn",
  "vercel",
  "channels",
  "webhooks",
];
const unrecorded: SetupStep[] = ["preflight", "signIn"];

type Io = { out(line: string): void };

/**
 * Runs every setup step in order and returns the production URL.
 * On continue (or resume), a step in `completedSteps` is skipped unless a later step that still has to run needs its value (see `consumers`); then the idempotent step runs again to supply it.
 */
export async function runSetup(input: {
  args: CliArgs;
  env: Env;
  prompt: PromptFn;
  steps?: StepTable;
  out?: Io["out"];
  cwd?: string;
  onContext?: (ctx: SetupContext) => void;
}): Promise<{ productionUrl: string }> {
  const { args } = input;
  const steps = input.steps ?? defaultSteps;
  const out =
    input.out ?? ((line: string) => process.stdout.write(`${line}\n`));
  const cwd = input.cwd ?? process.cwd();
  const template = args.template ?? `v${cliVersion}`;
  if (template.includes(".."))
    throw new SetupError({
      step: "download",
      userMessage: "The --template value is not allowed",
      why: `"${template}" contains "..", which could point outside the Botstack repository.`,
      fix: "Pass a branch, tag or commit of ComposioHQ/botstack, or a path to a local template folder without ..",
    });

  const stopAfter = (input.env.BOTSTACK_E2E_STOP_AFTER ?? "").trim();
  const stopStep = setupSteps.find((step) => step === stopAfter);
  if (stopAfter !== "" && stopStep === undefined)
    throw new SetupError({
      step: "preflight",
      userMessage: "BOTSTACK_E2E_STOP_AFTER isn't a setup step",
      why: `"${stopAfter}" is not one of: ${setupSteps.join(", ")}.`,
      fix: "Set BOTSTACK_E2E_STOP_AFTER to one of those steps, or unset it.",
    });

  const dirFlag = args.dir === undefined ? undefined : resolve(cwd, args.dir);
  const setupFolder = resolve(cwd, args.dir ?? ".");
  const command =
    args.command ??
    ((await loadSetupState(setupFolder, "preflight")) === undefined
      ? "create"
      : "continue");
  const continuing = command === "resume" || command === "continue";

  const ctx: SetupContext = {
    args: { ...args, command },
    channelEnv: {},
    channelExistingEnv: {},
    channelExistingEnvNames: new Set(),
    stale: false,
    env: input.env,
    prompt: input.prompt,
    cwd,
    template,
    dir: continuing ? setupFolder : dirFlag,
    info(message) {
      out(message);
      ctx.log?.write(message);
    },
    openLog(dir) {
      const runLog = createRunLog(dir);
      ctx.log = { ...runLog, info: ctx.info };
    },
  };
  input.onContext?.(ctx);

  if (continuing && ctx.dir !== undefined) {
    const state = await loadSetupState(ctx.dir, "preflight");
    if (state === undefined) throw new NothingToResumeError(ctx.dir);
    ctx.openLog(ctx.dir);
  }

  for (const step of setupSteps) {
    const state =
      ctx.dir === undefined ? undefined : await loadSetupState(ctx.dir, step);
    const completed = state?.completedSteps ?? [];
    if (state?.redeployNeeded === true) ctx.stale = true;
    const runs = new Set<SetupStep>();
    for (const candidate of [...setupSteps].reverse()) {
      const needed = (consumers[candidate] ?? []).some((c) => runs.has(c));
      if (
        !completed.includes(candidate) ||
        needed ||
        alwaysRun.includes(candidate)
      )
        runs.add(candidate);
    }
    if (step === "deploy" && completed.includes("deploy") && !ctx.stale) {
      ctx.info("✓ Deploy: already done");
      continue;
    }
    const staleStep = ctx.stale && (step === "env" || step === "deploy");
    if (!runs.has(step) && !staleStep) continue;
    const failed = await steps[step](ctx).then(
      () => undefined,
      (error: Error) => error,
    );
    if (ctx.stale && ctx.dir !== undefined) {
      const unmarked = await markRedeployNeeded(ctx.dir).then(
        () => undefined,
        (error: Error) => error,
      );
      if (unmarked !== undefined && failed === undefined) throw unmarked;
      if (unmarked !== undefined)
        ctx.log?.write(
          `Couldn't record that the bot needs a redeploy: ${unmarked.message}`,
        );
    }
    if (failed !== undefined) throw failed;
    if (!unrecorded.includes(step) && ctx.dir !== undefined)
      await completeStep(ctx.dir, step);
    if (step === "deploy" && ctx.dir !== undefined) {
      await clearRedeployNeeded(ctx.dir);
      ctx.stale = false;
    }
    if (step === stopStep) throw new StoppedForTestError(step);
  }

  const productionUrl = ctx.vercel?.productionUrl;
  if (productionUrl === undefined)
    throw new SetupError({
      step: "vercel",
      userMessage: "The Vercel step finished without a production URL",
      why: "This is a bug in create-botstack.",
      fix: `Report it at ${botstackIssuesUrl}.`,
    });
  ctx.info(`Your bot is live at ${productionUrl}`);
  const channelNames = {
    slack: "Slack",
    imessage: "iMessage",
    telegram: "Telegram",
  };
  const picked = (ctx.answers?.selection.channels ?? []).map(
    (channel) => channelNames[channel],
  );
  if (picked.length > 0)
    ctx.info(
      `Next: sign up at ${productionUrl}, then open ${productionUrl}/settings to connect ${picked.join(", ")}. Each person who uses the bot connects their own there.`,
    );
  return { productionUrl };
}

import type { Answers } from "./answers/answers-schema.ts";
import type { Env } from "./answers/_utils/raw-answers.ts";
import type { CliArgs } from "./answers/parse-args.ts";
import type { PromptFn } from "./answers/prompt-fn.ts";
import type { SetupStep } from "./errors.ts";
import type { RunLog } from "./output/run-log.ts";
import type { VercelSession } from "./steps/vercel/vercel-sign-in.ts";

export type StepLog = RunLog & { info(message: string): void };

/** What one run knows so far. Each step fills in the values later steps read; none of it is written to setup.json. */
export type SetupContext = {
  args: CliArgs;
  env: Env;
  prompt: PromptFn;
  cwd: string;
  template: string;
  dir?: string;
  answers?: Answers;
  log?: StepLog;
  signIn?: {
    github: { gh: string; login: string };
    vercel: VercelSession;
  };
  github?: { repoId: number; repoFullName: string };
  vercel?: {
    teamId: string;
    teamSlug: string;
    plan: "hobby" | "pro" | "enterprise";
    projectId: string;
    productionUrl: string;
    productionUrlConfirmed: boolean;
  };
  stores?: {
    migrationUrl: string | undefined;
    projectEnv: Record<string, string>;
  };
  keys?: Record<string, string>;
  /** What the picked channels provisioned; `env` sets it on the project. */
  channelEnv: Record<string, string>;
  /** The channels' own variables as Vercel had them when `channels` ran. */
  channelExistingEnv: Record<string, string | undefined>;
  /** Which of the channels' value-free variables the project has (names only). */
  channelExistingEnvNames: Set<string>;
  /** True once something changed that the live deployment doesn't have yet; a completed deploy runs again only then. */
  stale: boolean;
  /** Prints a line and, once the run log is open, writes it there. */
  info(message: string): void;
  /** Opens the run log under `dir`; later steps log to `ctx.log`. */
  openLog(dir: string): void;
};

/** Each setup step as a function of the shared context. Injectable so tests run the command without a network. */
export type StepTable = Record<SetupStep, (ctx: SetupContext) => Promise<void>>;

import type { Env } from "../../answers/_utils/raw-answers.ts";
import type { PromptFn } from "../../answers/prompt-fn.ts";
import type { Machine } from "../../clis/machine.ts";
import type { ChannelId } from "../../prune/selection.ts";
import type { StepLog } from "../../setup-context.ts";

export type ChannelContext = {
  dir: string;
  machine: Machine;
  prompt: PromptFn;
  yes: boolean;
  env: Env;
  /** The bot's name, which channel services name their projects after. */
  projectName: string;
  vercel: {
    teamId: string;
    teamSlug: string;
    projectId: string;
    productionUrl: string;
  };
  /** The production values of `envNames`, as Vercel has them (undefined when unset or unreadable). */
  existingEnv: Record<string, string | undefined>;
  /** Which of the channel's `presenceNames` the project has for production. Values are never read. */
  existingEnvNames: Set<string>;
  log: StepLog;
  /** Writes variables to the Vercel project (production and preview) now, for a secret that exists only once and can't wait for the env step. */
  saveEnv(env: Record<string, string>): Promise<void>;
  /** Opens a page in the person's browser; tests pass a recorder. Default: the system browser. */
  open?: (url: string) => void;
};

export type ChannelSetup = {
  id: ChannelId;
  /** Names of the project variables this channel reads back to tell whether it is already set up. */
  envNames: string[];
  /** Variables read by name only: one whose value this process must never hold, or one Vercel may store as sensitive. */
  presenceNames?: string[];
  /** Before env: provision, return env vars to set. `changed` is false when everything was already done. */
  provision(
    ctx: ChannelContext,
  ): Promise<{ env: Record<string, string>; changed: boolean }>;
  /** After deploy: point the service at the production alias and verify. */
  connect(ctx: ChannelContext): Promise<void>;
};

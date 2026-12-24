export const setupSteps = [
  "preflight",
  "signIn",
  "answers",
  "download",
  "prune",
  "github",
  "vercel",
  "stores",
  "keys",
  "channels",
  "env",
  "migrate",
  "deploy",
  "webhooks",
] as const;

/** Where SetupError fixes send template and CLI bugs. */
export const botstackIssuesUrl =
  "https://github.com/crudeamericana/totalbot/issues";

export type SetupStep = (typeof setupSteps)[number];

/**
 * A setup failure the formatter prints as `✖ <userMessage>` / `Why:` / `Fix:` / `Then run:`, so `fix` never names the command itself.
 * `Then run:` is `resume` once setup state exists, else a new setup; `nextCommand` overrides that. Copy has no stack traces, raw API bodies or secrets; `cause` is only shown with `--verbose`.
 */
export class SetupError extends Error {
  readonly _tag = "SetupError";
  override readonly name = "SetupError";
  readonly step: SetupStep;
  readonly userMessage: string;
  readonly why: string;
  readonly fix: string;
  readonly nextCommand?: "resume" | "create";

  constructor(details: {
    step: SetupStep;
    userMessage: string;
    why: string;
    fix: string;
    nextCommand?: "resume" | "create";
    cause?: Error;
  }) {
    super(details.userMessage, { cause: details.cause });
    this.step = details.step;
    this.userMessage = details.userMessage;
    this.why = details.why;
    this.fix = details.fix;
    this.nextCommand = details.nextCommand;
  }
}

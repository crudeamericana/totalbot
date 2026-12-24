import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publicAnswersFixture } from "./answers/_utils/public-answers.fixture.ts";
import { yesPrompt } from "./answers/yes-prompt.ts";
import { SetupError } from "./errors.ts";
import { main } from "./main.ts";
import { nextCommandLine } from "./output/next-command-line.ts";
import type { StepTable } from "./setup-context.ts";
import { saveAnswers } from "./state/setup-state.ts";

const tempDir = () => mkdtempSync(join(tmpdir(), "botstack-main-"));

function table(overrides: Partial<StepTable> = {}): StepTable {
  const noop = async () => undefined;
  return {
    preflight: noop,
    signIn: noop,
    answers: async (ctx) => {
      await saveAnswers(ctx.dir ?? "", publicAnswersFixture);
    },
    download: noop,
    prune: noop,
    github: noop,
    vercel: async (ctx) => {
      ctx.vercel = {
        teamId: "team_1",
        teamSlug: "me",
        plan: "pro",
        projectId: "prj_1",
        productionUrl: "https://my-bot.vercel.app",
        productionUrlConfirmed: true,
      };
    },
    stores: noop,
    keys: noop,
    channels: noop,
    env: noop,
    migrate: noop,
    deploy: noop,
    webhooks: noop,
    ...overrides,
  };
}

function harness() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    deps: (steps: StepTable, extra: { interrupt?: AbortSignal } = {}) => ({
      env: {},
      prompt: yesPrompt,
      steps,
      io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) },
      ...extra,
    }),
  };
}

describe("main", () => {
  it("prints usage for --help and exits 0", async () => {
    const h = harness();
    expect(await main(["--help"], h.deps(table()))).toBe(0);
    const text = h.out.join("\n");
    expect(text).toContain("create-botstack");
    expect(text).toContain("python setup.py");
    expect(text).toContain("--yes");
    expect(text).toContain("--verbose");
  });

  it("exits 0 and prints the production URL on success", async () => {
    const h = harness();
    expect(await main(["--dir", tempDir()], h.deps(table()))).toBe(0);
    expect(h.out.join("\n")).toContain("https://my-bot.vercel.app");
  });

  it("exits 3 and says so when stopped for a test", async () => {
    const h = harness();
    const code = await main(["--dir", tempDir()], {
      ...h.deps(table()),
      env: { BOTSTACK_E2E_STOP_AFTER: "deploy" },
    });
    expect(code).toBe(3);
    expect(h.err.join("\n")).toContain("Stopped after deploy for a test.");
  });

  it("prints a SetupError through the formatter and exits 1", async () => {
    const h = harness();
    const steps = table({
      github: () =>
        Promise.reject(
          new SetupError({
            step: "github",
            userMessage: "No repo",
            why: "Because",
            fix: "Do this",
          }),
        ),
    });
    const dir = tempDir();
    expect(await main(["--dir", dir], h.deps(steps))).toBe(1);
    const text = h.err.join("\n");
    expect(text).toContain("✖ No repo");
    expect(text).toContain(`Then run: ${nextCommandLine("resume", dir)}`);
  });

  it("hides the stack of an unexpected error unless --verbose", async () => {
    const steps = table({
      github: () => Promise.reject(new TypeError("kaboom detail")),
    });
    const quiet = harness();
    expect(await main(["--dir", tempDir()], quiet.deps(steps))).toBe(1);
    expect(quiet.err.join("\n")).toContain("✖ ZipBot installer hit a bug");
    expect(quiet.err.join("\n")).not.toContain("kaboom detail");
    expect(quiet.err.join("\n")).not.toContain("    at ");

    const loud = harness();
    expect(
      await main(["--dir", tempDir(), "--verbose"], loud.deps(steps)),
    ).toBe(1);
    expect(loud.err.join("\n")).toContain("kaboom detail");
  });

  it("says there is nothing to resume, and how to start, with no resume line", async () => {
    const h = harness();
    expect(await main(["resume", "--dir", tempDir()], h.deps(table()))).toBe(1);
    const text = h.err.join("\n");
    expect(text).toContain("nothing to resume");
    expect(text).toContain("python setup.py");
    expect(text).not.toContain("npx create-botstack");
  });

  it("points at a new setup when the run failed before anything was saved", async () => {
    const h = harness();
    const steps = table({
      preflight: () =>
        Promise.reject(
          new SetupError({
            step: "preflight",
            userMessage: "Node is too old",
            why: "w",
            fix: "Install a newer Node.",
          }),
        ),
    });
    expect(await main(["--dir", tempDir()], h.deps(steps))).toBe(1);
    const text = h.err.join("\n");
    expect(text).toContain("Then run: python setup.py --dir ");
    expect(text).not.toContain("resume");
  });

  it("redacts registered secrets from a verbose error on screen and in the run log, where the error is written", async () => {
    const secret = "oauth-secret-value-123";
    const dir = tempDir();
    const steps = table({
      preflight: async (ctx) => {
        ctx.openLog(dir);
      },
      github: async (ctx) => {
        ctx.log?.registerSecret(secret);
        throw new SetupError({
          step: "github",
          userMessage: "No repo",
          why: "w",
          fix: "f",
          cause: new Error(`GitHub said ${secret}`),
        });
      },
    });
    const h = harness();
    expect(await main(["--dir", dir, "--verbose"], h.deps(steps))).toBe(1);
    const text = h.err.join("\n");
    expect(text).toContain("GitHub said [redacted]");
    expect(text).not.toContain(secret);
    const logs = join(dir, ".botstack", "logs");
    const logText = readFileSync(
      join(logs, readdirSync(logs)[0] ?? ""),
      "utf8",
    );
    expect(logText).toContain("✖ No repo");
    expect(logText).not.toContain(secret);
  });

  it("writes the cause to the run log without --verbose, still redacted, and keeps it off the screen", async () => {
    const secret = "oauth-secret-value-456";
    const dir = tempDir();
    const steps = table({
      preflight: async (ctx) => {
        ctx.openLog(dir);
      },
      github: async (ctx) => {
        ctx.log?.registerSecret(secret);
        throw new SetupError({
          step: "github",
          userMessage: "No repo",
          why: "w",
          fix: "f",
          cause: new Error(`GitHub said ${secret}`),
        });
      },
    });
    const h = harness();
    expect(await main(["--dir", dir], h.deps(steps))).toBe(1);
    expect(h.err.join("\n")).not.toContain("GitHub said");
    const logs = join(dir, ".botstack", "logs");
    const logText = readFileSync(
      join(logs, readdirSync(logs)[0] ?? ""),
      "utf8",
    );
    expect(logText).toContain("GitHub said [redacted]");
    expect(logText).not.toContain(secret);
  });

  it("on Ctrl-C prints the resume hint, exits 130 and shows no stack", async () => {
    const h = harness();
    const controller = new AbortController();
    const steps = table({
      github: () =>
        new Promise<void>(() => {
          setTimeout(() => controller.abort(), 5);
        }),
    });
    const dir = tempDir();
    const code = await main(
      ["--dir", dir],
      h.deps(steps, { interrupt: controller.signal }),
    );
    expect(code).toBe(130);
    expect(h.err.join("\n")).toBe(
      `Stopped. Then run: ${nextCommandLine("resume", dir)}`,
    );
    expect(h.out.join("\n")).not.toContain("    at ");
  });

  it("on Ctrl-C before anything was saved points at a new setup", async () => {
    const h = harness();
    const controller = new AbortController();
    const steps = table({
      preflight: () =>
        new Promise<void>(() => {
          setTimeout(() => controller.abort(), 5);
        }),
    });
    const dir = tempDir();
    expect(
      await main(
        ["--dir", dir],
        h.deps(steps, { interrupt: controller.signal }),
      ),
    ).toBe(130);
    expect(h.err.join("\n")).toBe(
      `Stopped. Then run: ${nextCommandLine("create", dir)}`,
    );
  });
});

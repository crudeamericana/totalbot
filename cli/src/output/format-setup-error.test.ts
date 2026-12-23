import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { botstackIssuesUrl, SetupError, setupSteps } from "../errors.ts";
import { HttpStatusError } from "../http/errors.ts";
import {
  formatSetupError,
  formatUnexpectedError,
} from "./format-setup-error.ts";

const logPath = "/tmp/app/.botstack/logs/run.log";

const error = new SetupError({
  step: "github",
  userMessage: "Couldn't create your GitHub repo.",
  why: "GitHub said the name is taken.",
  fix: "Pick another project name.",
  cause: new Error("outer", { cause: new Error("HTTP 422 raw body") }),
});

describe("formatSetupError", () => {
  it("prints the four labelled lines, then the log path", () => {
    expect(
      formatSetupError(error, { verbose: false, logPath, resumable: true }),
    ).toBe(
      [
        "✖ Couldn't create your GitHub repo.",
        "  Why: GitHub said the name is taken.",
        "  Fix: Pick another project name.",
        "  Then run: npx create-botstack resume",
        `  Log: ${logPath}`,
      ].join("\n"),
    );
  });

  it("keeps the --dir setup was run with, quoted when it has a space", () => {
    expect(
      formatSetupError(error, {
        verbose: false,
        logPath,
        resumable: true,
        dir: "/tmp/my bots/it's",
      }),
    ).toContain(
      "  Then run: npx create-botstack resume --dir '/tmp/my bots/it'\\''s'\n",
    );
  });

  it("points at a new setup when nothing was saved to resume", () => {
    const output = formatSetupError(error, {
      verbose: false,
      logPath,
      resumable: false,
    });
    expect(output).toContain("  Then run: npx create-botstack\n");
    expect(output).not.toContain("resume");
  });

  it("lets an error that needs a new setup say so even when one was saved", () => {
    const fresh = new SetupError({
      step: "vercel",
      userMessage: "Name taken",
      why: "w",
      fix: "Set BOTSTACK_PROJECT_NAME to a different name.",
      nextCommand: "create",
    });
    expect(
      formatSetupError(fresh, { verbose: false, logPath, resumable: true }),
    ).toContain("  Then run: npx create-botstack\n");
  });

  it("hides the cause without --verbose", () => {
    const output = formatSetupError(error, {
      verbose: false,
      logPath,
      resumable: true,
    });
    expect(output).not.toContain("HTTP 422");
    expect(output).not.toContain("outer");
  });

  it("appends the whole cause chain with --verbose", () => {
    const output = formatSetupError(error, {
      verbose: true,
      logPath,
      resumable: true,
    });
    expect(output).toContain("outer");
    expect(output).toContain("HTTP 422 raw body");
  });
});

describe("formatUnexpectedError", () => {
  it("names a bug and points to the issues URL and the log", () => {
    const output = formatUnexpectedError(new TypeError("x"), {
      verbose: false,
      logPath,
      resumable: true,
    });
    expect(output).toContain("✖ create-botstack hit a bug");
    expect(output).toContain(botstackIssuesUrl);
    expect(output).toContain(logPath);
    expect(output).toContain("  Then run: npx create-botstack resume");
    expect(output).not.toContain("Something went wrong");
    expect(output).not.toContain("TypeError: x");
  });

  it("shows the error itself with --verbose", () => {
    const output = formatUnexpectedError(new TypeError("boom detail"), {
      verbose: true,
      logPath,
      resumable: true,
    });
    expect(output).toContain("boom detail");
  });
});

describe("a service's answer in --verbose", () => {
  it("prints the response body of an HTTP error, so 'see Vercel's answer' holds", () => {
    const http = new SetupError({
      step: "stores",
      userMessage: "m",
      why: "w",
      fix: "f",
      cause: new HttpStatusError({
        status: 400,
        body: '{"error":{"code":"bad_request","message":"Plan not allowed"}}',
      }),
    });
    const output = formatSetupError(http, {
      verbose: true,
      logPath,
      resumable: true,
    });
    expect(output).toContain("Plan not allowed");
    expect(
      formatSetupError(http, { verbose: false, logPath, resumable: true }),
    ).not.toContain("Plan not allowed");
  });
});

describe("redaction and cause chains", () => {
  it("redacts secrets and tokens in verbose cause chains", () => {
    const leaky = new SetupError({
      step: "keys",
      userMessage: "m",
      why: "w",
      fix: "f",
      cause: new Error("bad abc123 and ghp_FAKE0000000000000000"),
    });
    const options = {
      verbose: true,
      logPath,
      resumable: true,
      secrets: ["abc123"],
    };
    for (const output of [
      formatSetupError(leaky, options),
      formatUnexpectedError(
        new Error("abc123 ghp_FAKE0000000000000000"),
        options,
      ),
    ]) {
      expect(output).toContain("[redacted]");
      expect(output).not.toContain("abc123");
      expect(output).not.toContain("ghp_");
    }
  });

  it("prints a string cause", () => {
    const withString = new SetupError({
      step: "keys",
      userMessage: "m",
      why: "w",
      fix: "f",
      cause: Object.assign(new Error("top"), { cause: "plain text cause" }),
    });
    expect(
      formatSetupError(withString, { verbose: true, logPath, resumable: true }),
    ).toContain("Cause: plain text cause");
  });

  it("stops on a circular cause", () => {
    const loop = new Error("loop");
    loop.cause = loop;
    const output = formatUnexpectedError(loop, {
      verbose: true,
      logPath,
      resumable: true,
    });
    expect(output.match(/Cause:/g)).toHaveLength(1);
  });
});

describe("setupSteps", () => {
  it("is the global step order", () => {
    expect(setupSteps).toEqual([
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
    ]);
  });
});

describe("fix copy", () => {
  it("never names the next command itself, since the formatter prints it", () => {
    const sourceRoot = fileURLToPath(new URL("..", import.meta.url));
    const sources = readdirSync(sourceRoot, {
      recursive: true,
      encoding: "utf8",
    })
      .filter(
        (file) =>
          file.endsWith(".ts") &&
          !file.endsWith(".test.ts") &&
          file !== "usage.ts",
      )
      .map((file) => readFileSync(join(sourceRoot, file), "utf8"));
    const offending = sources
      .flatMap((source) => source.split("\n"))
      .filter((line) =>
        /run the command again|create-botstack resume|then run resume/i.test(
          line,
        ),
      );
    expect(offending).toEqual([]);
  });
});

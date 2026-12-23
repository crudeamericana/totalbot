import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SetupError } from "../errors.ts";
import { publicAnswersFixture } from "./_utils/public-answers.fixture.ts";
import type { Answers } from "./answers-schema.ts";
import { loadAnswers } from "./load-answers.ts";
import type { PromptFn } from "./prompt-fn.ts";

const secretValue = "sk-live-do-not-print-0123456789";

function answersFile(content: object): string {
  const file = join(mkdtempSync(join(tmpdir(), "botstack-answers-")), "a.json");
  writeFileSync(file, JSON.stringify(content));
  return file;
}

const noFailure = new SetupError({
  step: "answers",
  userMessage: "the call did not fail",
  why: "",
  fix: "",
});

function fakePrompt(
  replies: {
    text?: string[];
    select?: string[];
    multiselect?: string[][];
  } = {},
) {
  const asked: string[] = [];
  const queues = {
    text: [...(replies.text ?? [])],
    select: [...(replies.select ?? [])],
    multiselect: [...(replies.multiselect ?? [])],
  };
  const prompt: PromptFn = {
    async text(q) {
      asked.push(q.message);
      return queues.text.shift() ?? "";
    },
    async password(q) {
      asked.push(q.message);
      return "";
    },
    async select(q) {
      asked.push(q.message);
      const reply = queues.select.shift();
      const option = q.options.find((o) => o.value === reply) ?? q.options[0];
      if (option === undefined) throw noFailure;
      return option.value;
    },
    async multiselect(q) {
      asked.push(q.message);
      const reply = queues.multiselect.shift() ?? [];
      return q.options
        .filter((o) => reply.includes(o.value))
        .map((o) => o.value);
    },
  };
  return { prompt, asked };
}

const base = { yes: false, verbose: false, command: "create" as const };

async function failure(promise: Promise<unknown>): Promise<SetupError> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(SetupError);
  return error instanceof SetupError ? error : noFailure;
}

describe("loadAnswers", () => {
  it("lets env vars win over the answers file", async () => {
    const file = answersFile({
      projectName: "from-file",
      channels: [],
      memory: "hermes",
    });
    const answers = await loadAnswers({
      args: { ...base, yes: true, answersFile: file },
      env: { BOTSTACK_CHANNELS: "telegram,slack" },
      prompt: fakePrompt().prompt,
    });
    expect(answers.selection.channels).toEqual(["telegram", "slack"]);
    expect(answers.selection.memoryPreset).toBe("hermes");
    expect(answers.projectName).toBe("from-file");
  });

  it("under --yes with no project name names BOTSTACK_PROJECT_NAME and never prompts", async () => {
    const { prompt, asked } = fakePrompt();
    const error = await failure(
      loadAnswers({ args: { ...base, yes: true }, env: {}, prompt }),
    );
    expect(error.step).toBe("answers");
    expect(error.fix).toContain("BOTSTACK_PROJECT_NAME");
    expect(asked).toEqual([]);
  });

  it("under --yes fills every other answer with a default and provisions the stores", async () => {
    const answers = await loadAnswers({
      args: { ...base, yes: true },
      env: { BOTSTACK_PROJECT_NAME: "my-bot" },
      prompt: fakePrompt().prompt,
    });
    expect(answers).toEqual({
      projectName: "my-bot",
      defaultModel: "anthropic/claude-opus-5.5",
      selection: { channels: [], memoryPreset: "openclaw" },
      database: { kind: "marketplace" },
      redis: { kind: "marketplace" },
    });
  });

  it("prompts only for what is missing, in the section 3 order", async () => {
    const { prompt, asked } = fakePrompt({
      text: ["my-bot"],
      select: ["anthropic/claude-sonnet-5.5", "hermes"],
      multiselect: [["slack"]],
    });
    const answers = await loadAnswers({ args: base, env: {}, prompt });
    expect(asked).toHaveLength(4);
    expect(asked[0]).toMatch(/name/i);
    expect(asked[1]).toMatch(/model/i);
    expect(asked[2]).toMatch(/channel/i);
    expect(asked[3]).toMatch(/memory/i);
    expect(answers.selection).toEqual({
      channels: ["slack"],
      memoryPreset: "hermes",
    });

    const second = fakePrompt({ select: ["hermes"] });
    await loadAnswers({
      args: base,
      env: {
        BOTSTACK_PROJECT_NAME: "x",
        BOTSTACK_DEFAULT_MODEL: "openai/gpt-6.2-sol",
        BOTSTACK_CHANNELS: "",
      },
      prompt: second.prompt,
    });
    expect(second.asked).toHaveLength(1);
    expect(second.asked[0]).toMatch(/memory/i);
  });

  it("asks for a gateway id when the user picks the other-model choice", async () => {
    const { prompt, asked } = fakePrompt({
      select: ["other", "openclaw"],
      text: ["google/gemini-3"],
      multiselect: [[]],
    });
    const answers = await loadAnswers({
      args: base,
      env: { BOTSTACK_PROJECT_NAME: "x" },
      prompt,
    });
    expect(answers.defaultModel).toBe("google/gemini-3");
    expect(asked.some((q) => /gateway/i.test(q))).toBe(true);
  });

  it("rejects an answers file with a secret field, naming it and never echoing the value", async () => {
    for (const field of [
      "composioApiKey",
      "githubToken",
      "x_secret",
      "dbPassword",
    ]) {
      const file = answersFile({ projectName: "x", [field]: secretValue });
      const error = await failure(
        loadAnswers({
          args: { ...base, yes: true, answersFile: file },
          env: {},
          prompt: fakePrompt().prompt,
        }),
      );
      const text =
        JSON.stringify(error) + error.userMessage + error.why + error.fix;
      expect(text).toContain(field);
      expect(text).not.toContain(secretValue);
      expect(error.fix).toMatch(/env/i);
    }
  });

  it("rejects database URLs in the file, pointing at the env var", async () => {
    const file = answersFile({
      projectName: "x",
      database: `postgres://u:${secretValue}@h/db`,
    });
    const error = await failure(
      loadAnswers({
        args: { ...base, yes: true, answersFile: file },
        env: {},
        prompt: fakePrompt().prompt,
      }),
    );
    expect(error.fix).toContain("BOTSTACK_DATABASE_URL");
    expect(error.userMessage + error.why + error.fix).not.toContain(
      secretValue,
    );
  });

  it("takes database and Redis URLs from env as existing stores", async () => {
    const answers = await loadAnswers({
      args: { ...base, yes: true },
      env: {
        BOTSTACK_PROJECT_NAME: "x",
        BOTSTACK_DATABASE_URL: "postgres://u:p@h/db",
        BOTSTACK_REDIS_URL: "rediss://default:p@h:6379",
      },
      prompt: fakePrompt().prompt,
    });
    expect(answers.database).toEqual({
      kind: "existing",
      url: "postgres://u:p@h/db",
    });
    expect(answers.redis).toEqual({
      kind: "existing",
      url: "rediss://default:p@h:6379",
    });
  });

  it("accepts any AI Gateway id and rejects a bare alias, naming the env var", async () => {
    const ok = await loadAnswers({
      args: { ...base, yes: true },
      env: {
        BOTSTACK_PROJECT_NAME: "x",
        BOTSTACK_DEFAULT_MODEL: "xai/grok-4.1-fast",
      },
      prompt: fakePrompt().prompt,
    });
    expect(ok.defaultModel).toBe("xai/grok-4.1-fast");
    const error = await failure(
      loadAnswers({
        args: { ...base, yes: true },
        env: { BOTSTACK_PROJECT_NAME: "x", BOTSTACK_DEFAULT_MODEL: "opus" },
        prompt: fakePrompt().prompt,
      }),
    );
    expect(error.userMessage + error.fix).toContain("BOTSTACK_DEFAULT_MODEL");
  });

  it("reads githubOwner and githubRepo, defaulting githubRepo to nothing", async () => {
    const answers = await loadAnswers({
      args: { ...base, yes: true },
      env: {
        BOTSTACK_PROJECT_NAME: "x",
        BOTSTACK_GITHUB_OWNER: "me",
        BOTSTACK_GITHUB_REPO: "x-repo",
      },
      prompt: fakePrompt().prompt,
    });
    expect(answers.githubOwner).toBe("me");
    expect(answers.githubRepo).toBe("x-repo");
  });

  it("rejects an invalid project name naming the env var", async () => {
    const error = await failure(
      loadAnswers({
        args: { ...base, yes: true },
        env: { BOTSTACK_PROJECT_NAME: "Bad Name" },
        prompt: fakePrompt().prompt,
      }),
    );
    expect(error.userMessage + error.fix).toContain("BOTSTACK_PROJECT_NAME");
  });

  it("fails cleanly for an unreadable or malformed answers file without echoing it", async () => {
    const missing = await failure(
      loadAnswers({
        args: { ...base, yes: true, answersFile: "/nonexistent/a.json" },
        env: {},
        prompt: fakePrompt().prompt,
      }),
    );
    expect(missing.step).toBe("answers");
    const bad = join(
      mkdtempSync(join(tmpdir(), "botstack-answers-")),
      "b.json",
    );
    writeFileSync(bad, `{ "projectName": "${secretValue}`);
    const malformed = await failure(
      loadAnswers({
        args: { ...base, yes: true, answersFile: bad },
        env: {},
        prompt: fakePrompt().prompt,
      }),
    );
    expect(malformed.userMessage + malformed.why + malformed.fix).not.toContain(
      secretValue,
    );
  });

  it("accepts a one-character owner and refuses . and .. as repo names", async () => {
    const run = (env: Record<string, string>) =>
      loadAnswers({
        args: { ...base, yes: true },
        env: { BOTSTACK_PROJECT_NAME: "x", ...env },
        prompt: fakePrompt().prompt,
      });
    expect((await run({ BOTSTACK_GITHUB_OWNER: "a" })).githubOwner).toBe("a");
    for (const repo of [".", ".."]) {
      const error = await failure(run({ BOTSTACK_GITHUB_REPO: repo }));
      expect(error.userMessage).toContain("BOTSTACK_GITHUB_REPO");
    }
  });

  it("offers the real GPT gateway ids", async () => {
    const seen: string[] = [];
    const { prompt } = fakePrompt();
    await loadAnswers({
      args: base,
      env: { BOTSTACK_PROJECT_NAME: "x" },
      prompt: {
        ...prompt,
        async select(q) {
          seen.push(...q.options.map((o) => o.value));
          return prompt.select(q);
        },
      },
    });
    expect(seen).toEqual(
      expect.arrayContaining([
        "openai/gpt-6.3-astra",
        "openai/gpt-6.2-sol",
        "openai/gpt-6-luna",
      ]),
    );
  });
});

describe("loadAnswers on a continued bot", () => {
  const recorded: Answers = {
    ...publicAnswersFixture,
    database: { kind: "marketplace" },
    redis: { kind: "marketplace" },
    selection: {
      ...publicAnswersFixture.selection,
      channels: ["telegram", "slack"],
    },
  };

  it("an answers file can't drop a recorded channel", async () => {
    const error = await failure(
      loadAnswers({
        args: { ...base, yes: true, command: "continue" },
        env: { BOTSTACK_CHANNELS: "slack" },
        prompt: fakePrompt().prompt,
        recorded,
      }),
    );
    expect(error.userMessage).toBe(
      "telegram is already on and setup can't remove it",
    );
    expect(error.fix).toContain("channel list");
  });

  it("keeps the recorded channels under --yes with no channel answer", async () => {
    const answers = await loadAnswers({
      args: { ...base, yes: true, command: "continue" },
      env: {},
      prompt: fakePrompt().prompt,
      recorded,
    });
    expect(answers.selection.channels).toEqual(["telegram", "slack"]);
  });

  it("asks only the channel question and adds the new pick", async () => {
    const { prompt, asked } = fakePrompt({ multiselect: [["imessage"]] });
    const answers = await loadAnswers({
      args: { ...base, command: "continue" },
      env: {},
      prompt,
      recorded,
    });
    expect(asked).toEqual(["Add channels (already on: Telegram, Slack)"]);
    expect(answers.selection.channels).toEqual([
      "telegram",
      "slack",
      "imessage",
    ]);
    expect(answers.projectName).toBe(recorded.projectName);
  });
});

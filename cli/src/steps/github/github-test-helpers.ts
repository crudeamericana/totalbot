import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import type { PromptFn } from "../../answers/prompt-fn.ts";
import { SetupError } from "../../errors.ts";

const roots: string[] = [];
export const tempDir = (prefix: string) => {
  const root = mkdtempSync(join(tmpdir(), prefix));
  roots.push(root);
  return root;
};
export function cleanTempDirs() {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
}

export type Call = { method: string; url: string; body: string | undefined };

export function stubGithub(
  handler: (call: Call) => Response | undefined,
): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit) => {
      const call: Call = {
        method: init.method ?? "GET",
        url,
        body: typeof init.body === "string" ? init.body : undefined,
      };
      calls.push(call);
      return Promise.resolve(
        handler(call) ?? new Response("{}", { status: 404 }),
      );
    }),
  );
  return calls;
}

export const json = (body: object, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), init);

export function fakeLog() {
  const secrets: string[] = [];
  const lines: string[] = [];
  return {
    secrets,
    lines,
    log: {
      write: (line: string) => lines.push(line),
      registerSecret: (value: string) => secrets.push(value),
      info: (message: string) => lines.push(message),
    },
  };
}

export function fakePrompt(passwords: string[], selects: string[] = []) {
  const asked: string[] = [];
  const queue = [...passwords];
  const choices = [...selects];
  const prompt: PromptFn = {
    async text() {
      return "";
    },
    async password(q) {
      asked.push(q.message);
      return queue.shift() ?? "";
    },
    async select(q) {
      const wanted = choices.shift();
      const option = q.options.find((o) => o.value === wanted);
      if (option !== undefined) {
        asked.push(q.message);
        return option.value;
      }
      return Promise.reject(
        new SetupError({
          step: "answers",
          userMessage: `unexpected select: ${q.message}`,
          why: "The test prompt only answers passwords.",
          fix: "Answer it in the test.",
        }),
      );
    },
    async multiselect() {
      return [];
    },
  };
  return { prompt, asked };
}

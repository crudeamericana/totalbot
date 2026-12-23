import { expect } from "vitest";
import { services } from "../http/service.ts";
import type { CommandResult, Machine, RunOptions } from "./machine.ts";

const flagsWithValue = new Set(["--method", "-X", "-H", "--input"]);

function readApiCall(args: string[]) {
  const rest = args.slice(args.indexOf("api") + 1);
  const valueOf = (at: number) => rest[at + 1] ?? "";
  const takesValue = (at: number) => flagsWithValue.has(rest[at] ?? "");
  const flag = (names: string[]) =>
    rest.flatMap((arg, at) => (names.includes(arg) ? [valueOf(at)] : []));
  const headers = Object.fromEntries(
    flag(["-H"]).map((value) => {
      const colon = value.indexOf(":");
      return [value.slice(0, colon), value.slice(colon + 1).trim()];
    }),
  );
  const path = rest.find(
    (arg, at) => !arg.startsWith("-") && !(at > 0 && takesValue(at - 1)),
  );
  return {
    method: flag(["--method", "-X"])[0] ?? "GET",
    path: path ?? "",
    headers,
  };
}

const ok = (stdout: string): CommandResult => ({
  code: 0,
  stdout: Buffer.from(stdout),
  stderr: "",
});

/**
 * A Machine whose `gh api` and `vercel api` calls go to the test's stubbed `fetch` and come back the way each CLI prints them,
 * so step tests keep faking HTTP. Both CLIs answer as signed in; `whoami` returns `vercelUsername`.
 */
export function fetchBridgeMachine(
  options: { vercelUsername?: string; env?: Machine["env"] } = {},
): Machine {
  return {
    platform: "darwin",
    env: options.env ?? {},
    isFile: () => false,
    async run(command: string, args: string[], runOptions: RunOptions = {}) {
      const vercel = command === process.execPath;
      if (args.includes("--version")) return ok("gh version 2.0.0\n");
      if (vercel && args.includes("whoami"))
        return ok(
          JSON.stringify({ username: options.vercelUsername ?? "vercel-user" }),
        );
      if (!args.includes("api"))
        return {
          code: 1,
          stdout: Buffer.alloc(0),
          stderr: `unexpected ${args.join(" ")}`,
        };
      const call = readApiCall(args);
      const response = await fetch(
        `${services[vercel ? "vercel" : "github"].baseUrl}${call.path}`,
        { method: call.method, headers: call.headers, body: runOptions.stdin },
      );
      const body = Buffer.from(await response.arrayBuffer());
      if (vercel && !response.ok) {
        const text = body.toString();
        const message = /"message"\s*:\s*"([^"]*)"/.exec(text)?.[1] ?? text;
        return {
          code: 1,
          stdout: Buffer.alloc(0),
          stderr: `Error: ${message} (${response.status})\n`,
        };
      }
      const head = [`HTTP/2.0 ${response.status} ${response.statusText}`];
      response.headers.forEach((value, name) => head.push(`${name}: ${value}`));
      return {
        code: response.ok ? 0 : 1,
        stdout: Buffer.concat([
          Buffer.from(`${head.join("\r\n")}\r\n\r\n`),
          body,
        ]),
        stderr: response.ok ? "" : `gh: HTTP ${response.status}\n`,
      };
    },
  };
}

export type MachineCall = {
  command: string;
  args: string[];
  options: RunOptions;
};

export const result = (
  code: number,
  stdout = "",
  stderr = "",
): CommandResult => ({
  code,
  stdout: Buffer.from(stdout),
  stderr,
});

/** A Machine that answers each command from `answer` (code 127, as if not installed, when it returns nothing) and records every call. */
export function scriptedMachine(input: {
  platform: Machine["platform"];
  env?: Machine["env"];
  files?: string[];
  answer: (call: MachineCall) => CommandResult | undefined;
}): Machine & { calls: MachineCall[] } {
  const calls: MachineCall[] = [];
  return {
    platform: input.platform,
    env: input.env ?? {},
    calls,
    isFile: (path) => (input.files ?? []).includes(path),
    async run(command, args, options = {}) {
      const call = { command, args, options };
      calls.push(call);
      return input.answer(call) ?? result(127, "", `spawn ${command} ENOENT`);
    },
  };
}

/** A prompt whose `select` answers come from `choices` in order; every other question fails the test. */
export function choosingPrompt(choices: string[]) {
  const asked: string[] = [];
  const refuse = () => Promise.reject(new Error("unexpected prompt"));
  return {
    asked,
    prompt: {
      text: refuse,
      password: refuse,
      multiselect: refuse,
      async select<Value extends string>(question: {
        message: string;
        options: { value: Value; label: string }[];
      }): Promise<Value> {
        asked.push(question.message);
        const wanted = choices.shift();
        const option = question.options.find((o) => o.value === wanted);
        if (option === undefined)
          return expect.unreachable(`no option ${wanted ?? "(none left)"}`);
        return option.value;
      },
    },
  };
}

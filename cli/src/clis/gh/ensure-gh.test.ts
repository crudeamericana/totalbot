import { describe, expect, it } from "vitest";
import { SetupError } from "../../errors.ts";
import {
  choosingPrompt,
  result,
  scriptedMachine,
  type MachineCall,
} from "../cli-test-helpers.ts";
import type { Machine } from "../machine.ts";
import { ensureGh } from "./ensure-gh.ts";

const version = (call: MachineCall) => call.args[0] === "--version";

async function failure(promise: Promise<unknown>): Promise<SetupError> {
  const error = await promise.then(
    () => undefined,
    (caught: Error) => caught,
  );
  if (!(error instanceof SetupError))
    return expect.unreachable("expected a SetupError");
  return error;
}

/** gh is missing until the installer runs; `present` lists the other commands that answer `--version`. */
function machine(input: {
  platform: Machine["platform"];
  present?: string[];
  installs?: { code: number; puts: string };
  env?: Machine["env"];
  files?: string[];
}) {
  const state: { installedAt?: string } = {};
  const files = [...(input.files ?? [])];
  const scripted = scriptedMachine({
    platform: input.platform,
    env: input.env,
    files,
    answer: (call) => {
      if (call.options.interactive) {
        if (input.installs === undefined) return result(1);
        if (input.installs.code === 0) {
          state.installedAt = input.installs.puts;
          if (state.installedAt !== "gh") files.push(state.installedAt);
        }
        return result(input.installs.code);
      }
      if (!version(call)) return undefined;
      if (call.command === state.installedAt || files.includes(call.command))
        return result(0, "gh version 2.107.0");
      if ((input.present ?? []).includes(call.command)) return result(0);
      return undefined;
    },
  });
  return scripted;
}

const info = () => undefined;

describe("ensureGh", () => {
  it("uses gh from PATH without asking anything", async () => {
    const m = machine({ platform: "darwin", present: ["gh"] });
    const { prompt, asked } = choosingPrompt([]);
    expect(await ensureGh({ machine: m, prompt, yes: false, info })).toBe("gh");
    expect(asked).toEqual([]);
  });

  it("finds gh in its Windows install folder when this terminal's PATH predates the install", async () => {
    const exe = "C:\\Program Files\\GitHub CLI\\gh.exe";
    const m = machine({
      platform: "win32",
      env: { ProgramFiles: "C:\\Program Files" },
      files: [exe],
    });
    const { prompt } = choosingPrompt([]);
    expect(await ensureGh({ machine: m, prompt, yes: false, info })).toBe(exe);
  });

  it("on macOS offers Homebrew, runs it in the terminal, then uses the installed gh", async () => {
    const m = machine({
      platform: "darwin",
      present: ["brew"],
      installs: { code: 0, puts: "/opt/homebrew/bin/gh" },
    });
    const { prompt, asked } = choosingPrompt(["run"]);
    expect(await ensureGh({ machine: m, prompt, yes: false, info })).toBe(
      "/opt/homebrew/bin/gh",
    );
    expect(asked[0]).toContain("Install it now?");
    const install = m.calls.find((c) => c.options.interactive);
    expect(install).toMatchObject({ command: "brew", args: ["install", "gh"] });
  });

  it("on Windows offers winget with the exact GitHub CLI package", async () => {
    const exe = "C:\\Program Files\\GitHub CLI\\gh.exe";
    const m = machine({
      platform: "win32",
      env: { ProgramFiles: "C:\\Program Files" },
      present: ["winget"],
      installs: { code: 0, puts: exe },
    });
    const { prompt } = choosingPrompt(["run"]);
    expect(await ensureGh({ machine: m, prompt, yes: false, info })).toBe(exe);
    expect(m.calls.find((c) => c.options.interactive)).toMatchObject({
      command: "winget",
      args: ["install", "--id", "GitHub.cli", "--exact", "--source", "winget"],
    });
  });

  it("asks for a new terminal when the install worked but gh can't be found", async () => {
    const m = machine({
      platform: "win32",
      present: ["winget"],
      installs: { code: 0, puts: "D:\\elsewhere\\gh.exe" },
    });
    const { prompt } = choosingPrompt(["run"]);
    const error = await failure(
      ensureGh({ machine: m, prompt, yes: false, info }),
    );
    expect(error.fix).toBe("Open a new terminal window.");
  });

  it("says the install failed with the installer's exit code", async () => {
    const m = machine({
      platform: "darwin",
      present: ["brew"],
      installs: { code: 1, puts: "gh" },
    });
    const { prompt } = choosingPrompt(["run"]);
    const error = await failure(
      ensureGh({ machine: m, prompt, yes: false, info }),
    );
    expect(error.userMessage).toBe("The GitHub CLI didn't install");
    expect(error.why).toContain("exit code 1");
  });

  it("gives the install command instead of asking under --yes", async () => {
    const m = machine({ platform: "darwin", present: ["brew"] });
    const { prompt, asked } = choosingPrompt([]);
    const error = await failure(
      ensureGh({ machine: m, prompt, yes: true, info }),
    );
    expect(error.fix).toContain("brew install gh");
    expect(asked).toEqual([]);
    expect(m.calls.some((c) => c.options.interactive)).toBe(false);
  });

  it("stops with the install command when the person declines", async () => {
    const m = machine({ platform: "win32", present: ["winget"] });
    const { prompt } = choosingPrompt(["decline"]);
    const error = await failure(
      ensureGh({ machine: m, prompt, yes: false, info }),
    );
    expect(error.fix).toContain("winget install --id GitHub.cli");
  });

  it("links the installer when macOS has no Homebrew", async () => {
    const m = machine({ platform: "darwin" });
    const { prompt, asked } = choosingPrompt([]);
    const error = await failure(
      ensureGh({ machine: m, prompt, yes: false, info }),
    );
    expect(error.fix).toBe("Install it from https://cli.github.com.");
    expect(asked).toEqual([]);
  });

  it("links the Linux install guide on Linux", async () => {
    const m = machine({ platform: "linux" });
    const { prompt } = choosingPrompt([]);
    const error = await failure(
      ensureGh({ machine: m, prompt, yes: false, info }),
    );
    expect(error.fix).toContain("install_linux.md");
  });
});

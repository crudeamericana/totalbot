import { describe, expect, it } from "vitest";
import {
  choosingPrompt,
  result,
  scriptedMachine,
} from "../../../clis/cli-test-helpers.ts";
import { acceptIntegrationTerms } from "./accept-integration-terms.ts";

function run(
  options: { yes?: boolean; choices?: string[]; exitCode?: number } = {},
) {
  const machine = scriptedMachine({
    platform: "darwin",
    answer: () => result(options.exitCode ?? 0),
  });
  const { prompt, asked } = choosingPrompt(options.choices ?? ["run"]);
  const lines: string[] = [];
  const done = acceptIntegrationTerms({
    machine,
    prompt,
    yes: options.yes ?? false,
    integration: { slug: "neon", label: "Neon" },
    teamSlug: "composio-build",
    info: (line) => lines.push(line),
  });
  return { done, machine, asked, lines };
}

describe("acceptIntegrationTerms", () => {
  it("runs accept-terms in the terminal on the team the person chose", async () => {
    const { done, machine, asked } = run();
    expect(await done).toBe(true);
    expect(asked).toEqual([
      "Neon isn't installed on your Vercel team composio-build. Install it now? You'll read and accept its terms here.",
    ]);
    expect(machine.calls).toHaveLength(1);
    const [call] = machine.calls;
    expect(call?.command).toBe(process.execPath);
    expect(call?.args.slice(1)).toEqual([
      "integration",
      "accept-terms",
      "neon",
      "--scope",
      "composio-build",
    ]);
    expect(call?.args).not.toContain("--yes");
    expect(call?.options.interactive).toBe(true);
  });

  it("never accepts terms under --yes, and asks nothing", async () => {
    const { done, machine, asked } = run({ yes: true, choices: [] });
    expect(await done).toBe(false);
    expect(machine.calls).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("runs nothing when the person picks the browser", async () => {
    const { done, machine } = run({ choices: ["decline"] });
    expect(await done).toBe(false);
    expect(machine.calls).toEqual([]);
  });

  it("falls back to the browser when accept-terms fails, naming the command", async () => {
    const { done, lines } = run({ exitCode: 1 });
    expect(await done).toBe(false);
    expect(lines).toEqual([
      "Running vercel integration accept-terms neon --scope composio-build",
      "`vercel integration accept-terms neon --scope composio-build` stopped with exit code 1, so install Neon in the browser instead.",
    ]);
  });
});

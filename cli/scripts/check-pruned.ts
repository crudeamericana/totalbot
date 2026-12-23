import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { prune } from "../src/prune/prune.ts";
import { SetupError } from "../src/errors.ts";
import { copyTemplate } from "./_utils/copy-template.ts";
import { parseSelectionArgument } from "./_utils/parse-selection-argument.ts";
import { readDummyEnv } from "./_utils/read-dummy-env.ts";
import { runStep } from "./_utils/run-step.ts";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

const selectionJson = process.argv[2] ?? "";
const parsedSelection = parseSelectionArgument(selectionJson);
if (!parsedSelection.ok) {
  console.error(
    `✖ Not a valid selection: ${selectionJson}\n${parsedSelection.problems.map((problem) => `  ${problem}`).join("\n")}\nUsage: node cli/scripts/check-pruned.ts '{"channels":[],"memoryPreset":"hermes"}'`,
  );
  process.exitCode = 1;
} else {
  const selection = parsedSelection.selection;
  const rootDir = copyTemplate(repoRoot);
  const fail = (step: string, detail: string) => {
    console.error(
      `✖ ${step} failed for ${JSON.stringify(selection)}\n${detail}\n(copy kept at ${rootDir})`,
    );
    process.exitCode = 1;
  };

  const started = Date.now();
  try {
    await prune(rootDir, selection);
  } catch (caught) {
    fail(
      "prune",
      caught instanceof SetupError
        ? `${caught.userMessage}\nWhy: ${caught.why}\nFix: ${caught.fix}`
        : String(caught),
    );
  }

  const environment = process.exitCode ? {} : readDummyEnv(rootDir);
  const steps = [
    // The CLI's install step writes the lockfile for the pruned package set.
    ["install", ["pnpm", "install", "--no-frozen-lockfile"]],
    // Vercel installs with `--frozen-lockfile`, so the regenerated lockfile must satisfy it.
    ["frozen reinstall", ["pnpm", "install", "--frozen-lockfile"]],
    ["typecheck", ["pnpm", "typecheck"]],
    ["lint", ["pnpm", "lint"]],
    ["knip", ["pnpm", "knip"]],
    ["test", ["pnpm", "vitest", "run"]],
    ["format", ["pnpm", "format:check"]],
    ["build", ["pnpm", "exec", "next", "build"]],
  ] as const;

  for (const [step, command] of steps) {
    if (process.exitCode) break;
    if (step === "frozen reinstall") {
      rmSync(`${rootDir}/node_modules`, { recursive: true, force: true });
    }
    const result = await runStep(
      rootDir,
      step === "build"
        ? { ...environment, NODE_ENV: "production" }
        : environment,
      command,
    );
    process.stdout.write(`${result.ok ? "ok  " : "FAIL"} ${step}\n`);
    if (!result.ok) fail(step, result.tail);
  }
  if (!process.exitCode) {
    rmSync(rootDir, { recursive: true, force: true });
    process.stdout.write(
      `✔ ${JSON.stringify(selection)} passed in ${Math.round((Date.now() - started) / 1000)}s\n`,
    );
  }
}

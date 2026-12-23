import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";

const run = promisify(execFile);
const pluginEntry = fileURLToPath(new URL("../index.ts", import.meta.url));
const oxlintBin = fileURLToPath(
  new URL("../../../../node_modules/.bin/oxlint", import.meta.url),
);

const outputSchema = z.object({
  diagnostics: z.array(
    z.object({
      code: z.string(),
      labels: z.array(z.object({ span: z.object({ line: z.number() }) })),
    }),
  ),
});

const processFailureSchema = z.object({
  stdout: z.string().default(""),
  stderr: z.string().default(""),
  message: z.string().default(""),
});

function parseJson(text: string): object | null {
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export type Finding = { ruleId: string; line: number };

/** Lints `code` as if it lived at `filePath`, through the real oxlint binary with only `botstack/<rule>` on. */
export async function lintFixture(
  code: string,
  filePath: string,
  rule: string,
  siblingFiles: Record<string, string> = {},
): Promise<Finding[]> {
  // realpath: macOS tmpdir is a symlink, and oxlint reports cwd resolved.
  const dir = await realpath(await mkdtemp(join(tmpdir(), "botstack-lint-")));
  try {
    const file = join(dir, filePath);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, code);
    for (const [siblingPath, siblingCode] of Object.entries(siblingFiles)) {
      const sibling = join(dir, siblingPath);
      await mkdir(dirname(sibling), { recursive: true });
      await writeFile(sibling, siblingCode);
    }
    const config = join(dir, "lint-fixture.oxlintrc.json");
    await writeFile(
      config,
      JSON.stringify({
        categories: { correctness: "off" },
        jsPlugins: [{ name: "botstack", specifier: pluginEntry }],
        rules: { [`botstack/${rule}`]: "error" },
      }),
    );
    const args = ["-c", config, "--format", "json", file];
    // Run from the fixture root so `context.cwd` is the fixture's repo root.
    // oxlint exits 1 when it reports errors; its JSON is still on stdout.
    const outcome = await run(oxlintBin, args, { cwd: dir }).then(
      (result) => ({ stdout: result.stdout, stderr: result.stderr }),
      (failure) => processFailureSchema.parse(failure),
    );
    const output = outputSchema.safeParse(parseJson(outcome.stdout));
    if (!output.success) {
      throw new Error(
        `oxlint did not return diagnostics for botstack/${rule}.\nstderr: ${outcome.stderr}\nstdout: ${outcome.stdout}`,
      );
    }
    const ruleId = `botstack(${rule})`;
    return output.data.diagnostics
      .filter((diagnostic) => diagnostic.code === ruleId)
      .map((diagnostic) => ({
        ruleId: `botstack/${rule}`,
        line: diagnostic.labels[0]?.span.line ?? 0,
      }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fillRegistryTemplate } from "../fill-registry-template.ts";
import { moduleKinds, type ModuleManifest } from "../module-manifest.ts";
import { selectedModuleIds, type Selection } from "../selection.ts";
import { missingTemplateFileError } from "./missing-template-file-error.ts";
import { readKindModules } from "./read-kind-modules.ts";
import { readTemplateFile } from "./read-template-file.ts";
import { readTemplateJson } from "./read-template-json.ts";
import { removeMarkedBlocks } from "./remove-marked-blocks.ts";
import { packageJsonSchema, removePackages } from "./remove-packages.ts";

/**
 * Reads and validates the whole template before anything changes, so a broken template fails with the folder untouched.
 * Paths are relative to `rootDir`; `writes` holds only files whose contents change.
 */
export function planPrune(rootDir: string, selection: Selection) {
  const keptIds = selectedModuleIds(selection);
  const kept: ModuleManifest[] = [];
  const removed: ModuleManifest[] = [];
  const writes = new Map<string, string>();
  // These workflows run cli/ scripts and tests, so they go with them. A generated bot is its owner's
  // project, so Totalbot's own security contact doesn't belong in it.
  const deletes = [
    "cli",
    "SECURITY.md",
    ".github/workflows/prune-matrix.yml",
    ".github/workflows/cli-platforms.yml",
  ];

  for (const kind of moduleKinds) {
    const { template, modules } = readKindModules(rootDir, kind);
    for (const id of keptIds[kind]) {
      const manifest = modules.find((module) => module.id === id);
      if (manifest === undefined) {
        throw missingTemplateFileError(rootDir, `src/modules/${kind}/${id}`);
      }
      kept.push(manifest);
    }
    removed.push(...modules.filter(({ id }) => !keptIds[kind].includes(id)));
    writes.set(
      `src/modules/${kind}/index.ts`,
      fillRegistryTemplate(template, kind, keptIds[kind]),
    );
  }
  deletes.push(...removed.map(({ kind, id }) => `src/modules/${kind}/${id}`));

  const keptPackages = new Set(kept.flatMap(({ packages }) => packages));
  const packages = removePackages(
    readTemplateJson(rootDir, "package.json", packageJsonSchema),
    new Set(
      removed
        .flatMap(({ packages }) => packages)
        .filter((name) => !keptPackages.has(name)),
    ),
  );
  writes.set("package.json", packages.source);

  const env = removeMarkedBlocks(
    ".env.example",
    readTemplateFile(rootDir, ".env.example"),
    new Set(removed.map(({ id }) => id)),
  );
  writes.set(".env.example", env.source);

  for (const path of ["pnpm-workspace.yaml", "knip.jsonc"]) {
    const config = removeMarkedBlocks(
      path,
      readTemplateFile(rootDir, path),
      new Set(["cli"]),
    );
    writes.set(path, config.source);
  }

  return {
    deletes,
    writes: [...writes].filter(
      ([path, source]) =>
        !existsSync(join(rootDir, path)) ||
        readFileSync(join(rootDir, path), "utf8") !== source,
    ),
    report: {
      removedModules: removed.map(({ kind, id }) => `${kind}/${id}`).sort(),
      removedPackages: packages.removedPackages,
      removedEnv: env.removedVariables,
    },
  };
}

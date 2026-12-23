import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  moduleManifestSchema,
  type ModuleManifest,
  type moduleKinds,
} from "../module-manifest.ts";
import { readTemplateFile } from "./read-template-file.ts";
import { readTemplateJson } from "./read-template-json.ts";
import { templateBugError } from "./template-bug-error.ts";

/** Reads a kind's registry template and the module.json of every module folder on disk. */
export function readKindModules(
  rootDir: string,
  kind: (typeof moduleKinds)[number],
): { template: string; modules: ModuleManifest[] } {
  const kindPath = `src/modules/${kind}`;
  const template = readTemplateFile(rootDir, `${kindPath}/index.template.ts`);
  const modules = readdirSync(join(rootDir, kindPath), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const manifestPath = `${kindPath}/${entry.name}/module.json`;
      const manifest = readTemplateJson(
        rootDir,
        manifestPath,
        moduleManifestSchema,
      );
      if (manifest.id !== entry.name || manifest.kind !== kind) {
        throw templateBugError(`${manifestPath} does not match its folder`);
      }
      return manifest;
    });
  return { template, modules };
}

import { z } from "zod";
import type { packageJsonSchema } from "../../../prune/_utils/remove-packages.ts";

type PackageJson = z.infer<typeof packageJsonSchema>;

const fields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;
const dependenciesSchema = z.record(z.string(), z.string());
const versionIn = (
  json: PackageJson,
  field: (typeof fields)[number],
  name: string,
) => dependenciesSchema.safeParse(json[field]).data?.[name];

/**
 * The current package.json source with each of `packages` the template has and it lacks inserted into the same field at the template's version.
 * Key order and indentation are kept; a package goes before the first key that sorts after it. Null when nothing changes.
 */
export function addPackages(input: {
  currentSource: string;
  template: PackageJson;
  packages: string[];
}): string | null {
  const current = z
    .record(z.string(), z.json())
    .parse(JSON.parse(input.currentSource));
  const missing = input.packages.flatMap((name) => {
    if (fields.some((field) => versionIn(current, field, name))) return [];
    const field = fields.find((f) => versionIn(input.template, f, name));
    const version = field && versionIn(input.template, field, name);
    return field && version ? [{ name, field, version }] : [];
  });
  if (missing.length === 0) return null;
  const updated = missing.reduce<PackageJson>(
    (json, { name, field, version }) => {
      const entries = Object.entries(
        dependenciesSchema.safeParse(json[field]).data ?? {},
      );
      const at = entries.findIndex(([key]) => key.localeCompare(name) > 0);
      entries.splice(at === -1 ? entries.length : at, 0, [name, version]);
      return { ...json, [field]: Object.fromEntries(entries) };
    },
    current,
  );
  const indent = /^([ \t]+)"/m.exec(input.currentSource)?.[1] ?? "  ";
  const newline = input.currentSource.endsWith("\n") ? "\n" : "";
  return `${JSON.stringify(updated, null, indent)}${newline}`;
}

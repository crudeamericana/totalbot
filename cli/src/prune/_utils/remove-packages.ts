import { z } from "zod";

const dependencyFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;
const dependenciesSchema = z.record(z.string(), z.string());

export const packageJsonSchema = z.record(z.string(), z.json());

/** Rewrites package.json without `packages`, keeping key order and the JSON layout Prettier expects. */
export function removePackages(
  packageJson: z.infer<typeof packageJsonSchema>,
  packages: ReadonlySet<string>,
): { source: string; removedPackages: string[] } {
  const removedPackages = new Set<string>();
  const updated = { ...packageJson };
  for (const field of dependencyFields) {
    const dependencies = dependenciesSchema.safeParse(packageJson[field]);
    if (!dependencies.success) continue;
    updated[field] = Object.fromEntries(
      Object.entries(dependencies.data).filter(([name]) => {
        if (packages.has(name)) removedPackages.add(name);
        return !packages.has(name);
      }),
    );
  }
  return {
    source: `${JSON.stringify(updated, null, 2)}\n`,
    removedPackages: [...removedPackages].sort(),
  };
}

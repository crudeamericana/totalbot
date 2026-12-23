const nameRules = {
  channels: { file: "channel", suffix: "Channel" },
  "memory-presets": { file: "preset", suffix: "Preset" },
} as const;

type RegistryKind = keyof typeof nameRules;

const maxLineWidth = 80;

const camelCase = (id: string) =>
  id.replace(/-(\w)/g, (_match, letter: string) => letter.toUpperCase());

/**
 * Fills `/*@modules:imports*\/` and `/*@modules:list*\/` for ids sorted by name: import path `~/modules/<kind>/<id>/<file>`, export `<camelCase(id)><Suffix>`.
 * The output is already Prettier-clean (list on one line if it fits in 80 columns, else one entry per line).
 * Pure and dependency-free so the CLI can vendor it as-is.
 */
export function fillRegistryTemplate(
  template: string,
  kind: RegistryKind,
  ids: readonly string[],
): string {
  const { file, suffix } = nameRules[kind];
  const entries = [...ids].sort().map((id) => ({
    id,
    name: `${camelCase(id)}${suffix}`,
  }));
  const imports = entries
    .map(
      ({ id, name }) =>
        `import { ${name} } from "~/modules/${kind}/${id}/${file}";`,
    )
    .join("\n");
  const listPlaceholder = "/*@modules:list*/";
  // With no ids the placeholder's whole line goes, or Prettier sees two blank lines.
  return template
    .replace("/*@modules:imports*/\n", imports === "" ? "" : `${imports}\n`)
    .split("\n")
    .map((line) => {
      if (!line.includes(listPlaceholder)) return line;
      const single = line.replace(
        listPlaceholder,
        entries.map(({ name }) => name).join(", "),
      );
      if (single.length <= maxLineWidth) return single;
      const [prefix = "", suffixText = ""] = line.split(listPlaceholder);
      const indent = " ".repeat(line.length - line.trimStart().length);
      const rows = entries.map(({ name }) => `${indent}  ${name},`);
      return [prefix, ...rows, `${indent}${suffixText}`].join("\n");
    })
    .join("\n");
}

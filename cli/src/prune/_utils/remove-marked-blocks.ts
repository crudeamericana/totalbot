import { templateBugError } from "./template-bug-error.ts";

// `#` in .env.example and YAML, `//` in knip.jsonc, where markers sit indented inside the object.
const blockStart = /^(#|\/\/) @module ([a-z][a-z0-9-]*)$/;
const blockEnd = /^(#|\/\/) @end ([a-z][a-z0-9-]*)$/;
const variableName = /^#?\s*([A-Z][A-Z0-9_]*)=/;

type Marker = { comment: string; id: string };

const readMarker = (pattern: RegExp, line: string): Marker | undefined => {
  const [, comment, id] = pattern.exec(line.trim()) ?? [];
  return comment === undefined || id === undefined
    ? undefined
    : { comment, id };
};

/**
 * Drops the lines from `# @module <id>` (or `// @module <id>`) through its `@end <id>` for each id in `ids`.
 * Every block must close before the next opens, so a typo fails loudly instead of eating the rest of the file.
 */
export function removeMarkedBlocks(
  relativePath: string,
  source: string,
  ids: ReadonlySet<string>,
): { source: string; removedVariables: string[] } {
  const kept: string[] = [];
  const removedVariables: string[] = [];
  const openBlock = source
    .split("\n")
    .reduce<Marker | undefined>((open, line) => {
      const start = readMarker(blockStart, line);
      const end = readMarker(blockEnd, line);
      if (start !== undefined && open !== undefined) {
        throw templateBugError(
          `${relativePath} opens "${start.comment} @module ${start.id}" before "${open.comment} @end ${open.id}"`,
        );
      }
      if (end !== undefined && end.id !== open?.id) {
        throw templateBugError(
          `${relativePath} has "${end.comment} @end ${end.id}" without a matching "${end.comment} @module ${end.id}"`,
        );
      }
      const current = start ?? open;
      if (current !== undefined && ids.has(current.id)) {
        const name = variableName.exec(line)?.[1];
        if (name !== undefined) removedVariables.push(name);
      } else {
        kept.push(line);
      }
      return end === undefined ? current : undefined;
    }, undefined);
  if (openBlock !== undefined) {
    throw templateBugError(
      `${relativePath} has "${openBlock.comment} @module ${openBlock.id}" with no "${openBlock.comment} @end ${openBlock.id}"`,
    );
  }
  return { source: kept.join("\n"), removedVariables };
}

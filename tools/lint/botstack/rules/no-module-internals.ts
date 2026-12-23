import { posix } from "node:path";
import { srcRelativePath } from "../_utils/file-path.ts";
import { moduleSourceVisitor } from "../_utils/import-source.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

const stripExtension = (segment: string | undefined) =>
  segment?.replace(/\.tsx?$/, "");

/** Resolves an import to a path below `src/`, for `~/x` and relative sources. */
function resolveSource(
  importerPath: string,
  source: string,
): string | undefined {
  if (source.startsWith("~/")) return source.slice(2);
  if (source.startsWith(".")) {
    return posix.join(posix.dirname(importerPath), source);
  }
  return undefined;
}

export const noModuleInternals: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noModuleInternals:
        "`{{source}}` is inside the `{{id}}` {{kind}} module. Import from `~/modules/{{kind}}` (the registry) or `~/modules/{{kind}}/types` instead.",
    },
    schema: [],
  },
  create(context) {
    const importerPath = srcRelativePath(context.filename);
    if (importerPath === undefined) return {};
    const importer = importerPath.split("/");
    return moduleSourceVisitor((node, source) => {
      const target = resolveSource(importerPath, source)?.split("/");
      if (target?.[0] !== "modules" || target[1] === undefined) return;
      const kind = target[1];
      const id = stripExtension(target[2]);
      const isKindEntry = id === undefined || id === "index" || id === "types";
      if (isKindEntry) return;
      const isRegistry =
        importer[0] === "modules" &&
        importer[1] === kind &&
        importer.length === 3 &&
        stripExtension(importer[2]) === "index";
      const isSameModule =
        importer[0] === "modules" && importer[1] === kind && importer[2] === id;
      if (!isRegistry && !isSameModule) {
        context.report({
          node,
          messageId: "noModuleInternals",
          data: { source, id, kind },
        });
      }
    });
  },
};

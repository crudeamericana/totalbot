import {
  baseName,
  isTestFile,
  isTopLevel,
  normalizePath,
} from "../_utils/file-path.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const defaultMax = 6;

function isExempt(filename: string): boolean {
  const base = baseName(filename);
  return (
    base.endsWith(".tsx") ||
    base.endsWith(".d.ts") ||
    base.endsWith(".schema.ts") ||
    base === "index.ts" ||
    isTestFile(filename) ||
    normalizePath(filename).includes("/_utils/")
  );
}

export const maxFunctionsPerFile: RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      tooMany:
        "This file defines {{count}} top-level functions (limit {{max}}). Move helpers into a co-located `_utils/` folder, one per file.",
    },
    schema: [
      {
        type: "object",
        properties: { max: { type: "integer", minimum: 1 } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    if (isExempt(context.filename)) return {};
    const max = context.options[0]?.max ?? defaultMax;
    const topLevelFunctions: AstNode[] = [];
    return {
      FunctionDeclaration(node) {
        if (isTopLevel(node)) topLevelFunctions.push(node);
      },
      VariableDeclaration(node) {
        if (!isTopLevel(node)) return;
        for (const declarator of node.declarations ?? []) {
          const init = declarator.init?.type;
          if (
            init === "ArrowFunctionExpression" ||
            init === "FunctionExpression"
          ) {
            topLevelFunctions.push(declarator);
          }
        }
      },
      "Program:exit"(node) {
        const count = topLevelFunctions.length;
        if (count > max) {
          context.report({ node, messageId: "tooMany", data: { count, max } });
        }
      },
    };
  },
};

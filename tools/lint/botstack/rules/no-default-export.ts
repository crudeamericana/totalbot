import { baseName, isConfigFile, isInSrcFolder } from "../_utils/file-path.ts";
import { keyName } from "../_utils/ast.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

const nextSpecialFiles = new Set([
  "page",
  "layout",
  "route",
  "loading",
  "error",
  "not-found",
  "default",
  "template",
  "global-error",
]);

export const noDefaultExport: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noDefaultExport:
        "Use a named export. Default exports are only allowed for Next.js special files in src/app and for *.config files.",
    },
    schema: [],
  },
  create(context) {
    const stem = baseName(context.filename).replace(/\.(?:tsx?|jsx?)$/, "");
    const isNextSpecialFile =
      isInSrcFolder(context.filename, "app") && nextSpecialFiles.has(stem);
    if (isNextSpecialFile || isConfigFile(context.filename)) return {};
    return {
      ExportDefaultDeclaration(node) {
        context.report({ node, messageId: "noDefaultExport" });
      },
      ExportSpecifier(node) {
        if (keyName(node.exported) === "default") {
          context.report({ node, messageId: "noDefaultExport" });
        }
      },
    };
  },
};

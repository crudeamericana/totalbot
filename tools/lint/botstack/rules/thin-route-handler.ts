import { baseName, isInSrcFolder } from "../_utils/file-path.ts";
import { moduleSourceVisitor } from "../_utils/import-source.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

const heavyImports = [
  /^~\/server\/(?:db|clients\/composio)(?:\/|$)/,
  /^@composio\//,
  /^@prisma\//,
];

export const thinRouteHandler: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      heavyImport:
        "A route handler only verifies, parses and calls one server function. Move the `{{source}}` work into `~/server/<domain>/` and import that.",
    },
    schema: [],
  },
  create(context) {
    const isRouteHandler =
      isInSrcFolder(context.filename, "app") &&
      /^route\.tsx?$/.test(baseName(context.filename));
    if (!isRouteHandler) return {};
    return moduleSourceVisitor((node, source) => {
      if (heavyImports.some((pattern) => pattern.test(source))) {
        context.report({ node, messageId: "heavyImport", data: { source } });
      }
    });
  },
};

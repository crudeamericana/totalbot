import { keyName, nameOf, stringLiteral } from "../_utils/ast.ts";
import { baseName, normalizePath } from "../_utils/file-path.ts";
import type { AstNode, RuleModule, Scope } from "../_utils/rule-types.ts";

const processModules = new Set(["process", "node:process"]);
const configFilesThatReadEnv = new Set([
  "next.config.js",
  "prisma.config.ts",
  "playwright.config.ts",
  "vitest.config.ts",
]);

// `require("process")`, `await import("node:process")`.
function isProcessModuleLoad(node: AstNode | null | undefined): boolean {
  if (node?.type === "AwaitExpression") {
    const loaded = node.argument;
    return (
      loaded?.type === "ImportExpression" &&
      processModules.has(stringLiteral(loaded.source) ?? "")
    );
  }
  return (
    node?.type === "CallExpression" &&
    node.callee?.type === "Identifier" &&
    nameOf(node.callee) === "require" &&
    processModules.has(stringLiteral(node.arguments?.[0]) ?? "")
  );
}

export const noProcessEnv: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noProcessEnv:
        "Read environment variables through `env` from `src/env.js` (or a module's own `env.ts`), not `process.env`.",
    },
    schema: [],
  },
  create(context) {
    const path = normalizePath(context.filename);
    // The app's env module (T3 keeps it in JS), each module's own env.ts, and configs Next/Prisma/test runners load.
    const isAllowedFile =
      path.endsWith("/src/env.js") ||
      /\/src\/modules\/[^/]+\/[^/]+\/env\.ts$/.test(path) ||
      configFilesThatReadEnv.has(baseName(path));
    if (isAllowedFile) return {};
    // Local names bound to the process module by an import or `require`.
    const processAliases = new Set<string>();
    // A parameter or variable named `process` shadows the global.
    const declaresProcess = (scope: Scope | null): boolean =>
      scope !== null &&
      ((scope.set.get("process")?.defs.length ?? 0) > 0 ||
        declaresProcess(scope.upper));
    const isProcess = (node: AstNode | null | undefined): boolean => {
      if (!node) return false;
      if (node.type !== "Identifier") return isProcessModuleLoad(node);
      const name = nameOf(node) ?? "";
      if (processAliases.has(name)) return true;
      return (
        name === "process" &&
        !declaresProcess(context.sourceCode.getScope(node))
      );
    };
    const isEnvAccess = (member: AstNode) =>
      member.property !== undefined &&
      (member.computed !== true || member.property.type === "Literal") &&
      keyName(member.property) === "env";
    const patternReadsEnv = (pattern: AstNode | null | undefined) =>
      pattern?.type === "ObjectPattern" &&
      (pattern.properties ?? []).some(
        (property) => property.key && keyName(property.key) === "env",
      );
    return {
      ImportDeclaration(node) {
        if (!processModules.has(stringLiteral(node.source) ?? "")) return;
        for (const specifier of node.specifiers ?? []) {
          if (specifier.type !== "ImportSpecifier") {
            processAliases.add(nameOf(specifier.local) ?? "");
          } else if (keyName(specifier.imported) === "env") {
            context.report({ node: specifier, messageId: "noProcessEnv" });
          }
        }
      },
      // Re-exporting the process module's `env` hands the raw env to any importer.
      ExportAllDeclaration(node) {
        if (processModules.has(stringLiteral(node.source) ?? ""))
          context.report({ node, messageId: "noProcessEnv" });
      },
      ExportNamedDeclaration(node) {
        if (!processModules.has(stringLiteral(node.source) ?? "")) return;
        for (const specifier of node.specifiers ?? []) {
          if (keyName(specifier.local) === "env")
            context.report({ node: specifier, messageId: "noProcessEnv" });
        }
      },
      MemberExpression(node) {
        if (isProcess(node.object) && isEnvAccess(node))
          context.report({ node, messageId: "noProcessEnv" });
      },
      VariableDeclarator(node) {
        if (node.id?.type === "Identifier" && isProcessModuleLoad(node.init)) {
          processAliases.add(nameOf(node.id) ?? "");
        }
        if (isProcess(node.init) && patternReadsEnv(node.id)) {
          context.report({ node, messageId: "noProcessEnv" });
        }
      },
      AssignmentExpression(node) {
        if (isProcess(node.right) && patternReadsEnv(node.left)) {
          context.report({ node, messageId: "noProcessEnv" });
        }
      },
    };
  },
};

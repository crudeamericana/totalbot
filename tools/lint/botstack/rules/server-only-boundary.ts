import { moduleSourceVisitor } from "../_utils/import-source.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const serverOnlySources = /^~\/(?:server|modules)(?:\/|$)/;
// T3 keeps the browser's Better Auth client beside the server config.
const browserSafeSources = new Set(["~/server/better-auth/client"]);
// A `.schema` file is pure Zod, so a client form may validate with the procedure's own schema.
const pureSchemaSource = /^~\/server\/.+\.schema$/;

function isTypeOnly(node: AstNode): boolean {
  if (node.importKind === "type" || node.exportKind === "type") return true;
  const specifiers = node.specifiers ?? [];
  return (
    specifiers.length > 0 &&
    specifiers.every(
      (specifier) =>
        specifier.importKind === "type" || specifier.exportKind === "type",
    )
  );
}

export const serverOnlyBoundary: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      serverImportInClient:
        'A "use client" file cannot import `{{source}}`. Call a tRPC procedure instead, or import only its types with `import type`; a `.schema` file may be imported whole.',
    },
    schema: [],
  },
  create(context) {
    const imports: { node: AstNode; source: string }[] = [];
    const visitor = moduleSourceVisitor((node, source) => {
      const isServerOnly =
        serverOnlySources.test(source) &&
        !browserSafeSources.has(source) &&
        !pureSchemaSource.test(source);
      if (isServerOnly && !isTypeOnly(node)) {
        imports.push({ node, source });
      }
    });
    return {
      ...visitor,
      "Program:exit"(program) {
        const statements = Array.isArray(program.body) ? program.body : [];
        const isClientFile = statements.some(
          (statement) => statement.directive === "use client",
        );
        if (!isClientFile) return;
        for (const { node, source } of imports) {
          context.report({
            node,
            messageId: "serverImportInClient",
            data: { source },
          });
        }
      },
    };
  },
};

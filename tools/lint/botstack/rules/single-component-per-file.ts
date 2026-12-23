import { keyName, nameOf } from "../_utils/ast.ts";
import { baseName } from "../_utils/file-path.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

// PascalCase needs a lowercase letter, so SCREAMING_CASE constants are not components.
const isComponentName = (name: string | undefined): name is string =>
  name !== undefined && /^[A-Z]/.test(name) && /[a-z]/.test(name);

function isFunctionLike(node: AstNode | null | undefined): boolean {
  if (!node) return false;
  if (
    node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression"
  ) {
    return true;
  }
  // `memo(...)` and `React.memo(...)` alike.
  const callee =
    node.callee?.type === "MemberExpression"
      ? keyName(node.callee.property)
      : nameOf(node.callee);
  return (
    node.type === "CallExpression" &&
    (callee === "memo" || callee === "forwardRef")
  );
}

export const singleComponentPerFile: RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      multipleComponents:
        "Export one React component per file. Found {{count}}: {{names}}. Move the others into their own files.",
    },
    schema: [],
  },
  create(context) {
    if (!/\.[jt]sx$/.test(baseName(context.filename))) return {};
    const components: string[] = [];
    return {
      ExportNamedDeclaration(node) {
        const declaration = node.declaration;
        if (declaration?.type === "FunctionDeclaration") {
          const name = nameOf(declaration.id);
          if (isComponentName(name)) components.push(name);
        }
        if (declaration?.type === "VariableDeclaration") {
          for (const declarator of declaration.declarations ?? []) {
            const name = nameOf(declarator.id);
            if (isComponentName(name) && isFunctionLike(declarator.init)) {
              components.push(name);
            }
          }
        }
      },
      ExportDefaultDeclaration(node) {
        const name = nameOf(node.declaration?.id) ?? nameOf(node.declaration);
        if (isComponentName(name)) components.push(name);
      },
      "Program:exit"(node) {
        if (components.length > 1) {
          context.report({
            node,
            messageId: "multipleComponents",
            data: { count: components.length, names: components.join(", ") },
          });
        }
      },
    };
  },
};

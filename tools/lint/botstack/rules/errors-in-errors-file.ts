import { keyName, nameOf } from "../_utils/ast.ts";
import { baseName, isTestFile, isTopLevel } from "../_utils/file-path.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const endsInError = (name: string | undefined) =>
  name?.endsWith("Error") === true;

// `extends errors.BotstackError` names its class in the member's property.
const superClassName = (superClass: AstNode | null | undefined) =>
  superClass?.type === "MemberExpression"
    ? keyName(superClass.property)
    : nameOf(superClass);

// `const FooError = class extends Error {}` takes its name from the declarator.
const className = (node: AstNode) =>
  nameOf(node.id) ??
  (node.parent?.type === "VariableDeclarator"
    ? nameOf(node.parent.id)
    : undefined);

export const errorsInErrorsFile: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      moveToErrorsFile:
        "Error class `{{name}}` must live in a co-located `errors.ts` (or `<name>.errors.ts`), not in `{{file}}`.",
    },
    schema: [],
  },
  create(context) {
    const base = baseName(context.filename);
    const isHome = base === "errors.ts" || base.endsWith(".errors.ts");
    if (isHome || isTestFile(context.filename)) return {};
    const check = (node: AstNode) => {
      const name = className(node);
      if (endsInError(name) || endsInError(superClassName(node.superClass))) {
        context.report({
          node: node.id ?? node,
          messageId: "moveToErrorsFile",
          data: { name: name ?? "(anonymous)", file: base },
        });
      }
    };
    return {
      ClassDeclaration(node) {
        if (isTopLevel(node)) check(node);
      },
      ClassExpression: check,
    };
  },
};

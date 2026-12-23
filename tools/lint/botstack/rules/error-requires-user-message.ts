import { keyName, nameOf, someNode } from "../_utils/ast.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

function definesUserMessage(node: AstNode): boolean {
  switch (node.type) {
    case "PropertyDefinition":
      return keyName(node.key) === "userMessage";
    case "TSParameterProperty":
      return nameOf(node.parameter) === "userMessage";
    case "AssignmentExpression":
      return (
        node.left?.type === "MemberExpression" &&
        node.left.object?.type === "ThisExpression" &&
        keyName(node.left.property) === "userMessage"
      );
    default:
      return false;
  }
}

export const errorRequiresUserMessage: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      missingUserMessage:
        "`{{name}}` extends BotstackError, so it needs a `userMessage`: plain words saying what happened and what to do (§5.12).",
    },
    schema: [],
  },
  create(context) {
    return {
      ClassDeclaration(node) {
        const extendsBotstackError =
          nameOf(node.superClass) === "BotstackError";
        if (extendsBotstackError && !someNode(node, definesUserMessage)) {
          context.report({
            node: node.id ?? node,
            messageId: "missingUserMessage",
            data: { name: nameOf(node.id) ?? "(anonymous)" },
          });
        }
      },
    };
  },
};

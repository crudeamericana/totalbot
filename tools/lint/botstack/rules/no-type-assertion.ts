import type { RuleModule } from "../_utils/rule-types.ts";

export const noTypeAssertion: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noTypeAssertion:
        "Avoid type assertions with 'as'. Use 'satisfies', a type guard, or parse the value with Zod. Only 'as const' is allowed.",
    },
    schema: [],
  },
  create(context) {
    return {
      TSAsExpression(node) {
        const isConst =
          node.typeAnnotation?.type === "TSTypeReference" &&
          node.typeAnnotation.typeName?.name === "const";
        if (!isConst) context.report({ node, messageId: "noTypeAssertion" });
      },
      TSTypeAssertion(node) {
        context.report({ node, messageId: "noTypeAssertion" });
      },
    };
  },
};

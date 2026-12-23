import type { RuleModule } from "../_utils/rule-types.ts";

export const noLet: RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      noLet:
        "Avoid 'let'. Use 'const' and extract the logic into a helper that returns the value.",
    },
    schema: [],
  },
  create(context) {
    return {
      "VariableDeclaration[kind='let']"(node) {
        context.report({ node, messageId: "noLet" });
      },
    };
  },
};

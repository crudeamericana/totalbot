import { keyName, nameOf, valueNode } from "../_utils/ast.ts";
import { normalizePath } from "../_utils/file-path.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const tokenFor: Record<string, string> = {
  ease: "motion.ease",
  duration: "motion.fast, motion.base or motion.slow",
  staggerChildren: "motion.stagger",
};

function isTransition(node: AstNode): boolean {
  return (
    (node.type === "Property" && keyName(node.key) === "transition") ||
    (node.type === "JSXAttribute" && nameOf(node) === "transition")
  );
}

function isInsideTransition(node: AstNode | null | undefined): boolean {
  if (!node) return false;
  return isTransition(node) || isInsideTransition(node.parent);
}

export const motionTokens: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      useMotionToken:
        "Use {{token}} from `~/styles/motion` instead of a literal in a transition.",
    },
    schema: [],
  },
  create(context) {
    if (normalizePath(context.filename).endsWith("/src/styles/motion.ts")) {
      return {};
    }
    return {
      Property(node) {
        const token = tokenFor[keyName(node.key) ?? ""];
        const value = valueNode(node);
        const isLiteralValue =
          value?.type === "ArrayExpression" || value?.type === "Literal";
        if (token && isLiteralValue && isInsideTransition(node.parent)) {
          context.report({
            node,
            messageId: "useMotionToken",
            data: { token },
          });
        }
      },
    };
  },
};

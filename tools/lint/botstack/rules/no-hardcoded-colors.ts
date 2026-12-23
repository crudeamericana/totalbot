import { nameOf, staticStringNodes, valueNode } from "../_utils/ast.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const palette =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|mauve|olive|mist|taupe";
const utilities =
  "bg|text|border|ring|ring-offset|inset-ring|fill|stroke|from|via|to|outline|divide|shadow|inset-shadow|drop-shadow|text-shadow|decoration|accent|caret|placeholder";
const paletteClass = new RegExp(
  `(?<![\\w-])(?:${utilities})-(?:[a-z]{1,2}-)?(?:(?:${palette})-\\d{2,3}|black|white)(?![\\w-])`,
);
const colorLiteral = /#[0-9a-fA-F]{3,8}(?![\w-])|\b(?:rgb|hsl|oklch|oklab)a?\(/;
const darkVariant = /(?<![\w-])dark:/;
const classAttributes = new Set(["className", "class", "style"]);
const classHelpers = new Set(["cn", "cx", "clsx", "cva", "tv", "twMerge"]);

export const noHardcodedColors: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noHardcodedColor:
        "Use a design-system token class (`bg-canvas`, `text-ink`, `border-line`, `bg-action`), not the hardcoded color `{{color}}`.",
      noDarkVariant:
        "Drop the `dark:` variant: design-system tokens already switch with the theme.",
    },
    schema: [],
  },
  create(context) {
    // A `cn()` inside `className` is reached twice; each string reports once.
    const checked = new Set<AstNode>();
    const check = (root: AstNode) => {
      for (const { node, text } of staticStringNodes(root)) {
        if (checked.has(node)) continue;
        checked.add(node);
        const color =
          paletteClass.exec(text)?.[0] ?? colorLiteral.exec(text)?.[0];
        if (color) {
          context.report({
            node,
            messageId: "noHardcodedColor",
            data: { color },
          });
        }
        if (darkVariant.test(text)) {
          context.report({ node, messageId: "noDarkVariant" });
        }
      }
    };
    return {
      JSXAttribute(node) {
        const value = valueNode(node);
        if (value && classAttributes.has(nameOf(node) ?? "")) check(value);
      },
      CallExpression(node) {
        const isHelper =
          node.callee?.type === "Identifier" &&
          classHelpers.has(nameOf(node.callee) ?? "");
        if (isHelper)
          for (const argument of node.arguments ?? []) check(argument);
      },
    };
  },
};

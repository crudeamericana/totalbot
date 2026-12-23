import { stringLiteral } from "../_utils/ast.ts";
import { procedureName } from "../_utils/procedure-file.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

export const requireProcedureSchema: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      missingSchema:
        "Procedure `{{name}}` must import its input and output schemas from `./{{name}}.schema`.",
    },
    schema: [],
  },
  create(context) {
    const name = procedureName(context.filename);
    if (name === undefined) return {};
    const imported: string[] = [];
    return {
      ImportDeclaration(node) {
        const source = stringLiteral(node.source);
        if (source !== undefined) imported.push(source);
      },
      "Program:exit"(node) {
        if (!imported.includes(`./${name}.schema`)) {
          context.report({ node, messageId: "missingSchema", data: { name } });
        }
      },
    };
  },
};

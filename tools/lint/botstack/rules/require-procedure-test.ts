import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { procedureName } from "../_utils/procedure-file.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

export const requireProcedureTest: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      missingTest:
        "Procedure `{{name}}` needs a co-located contract test at `{{name}}.test.ts`.",
    },
    schema: [],
  },
  create(context) {
    const name = procedureName(context.filename);
    if (name === undefined) return {};
    const testFile = join(dirname(context.filename), `${name}.test.ts`);
    if (existsSync(testFile)) return {};
    return {
      Program(node) {
        context.report({ node, messageId: "missingTest", data: { name } });
      },
    };
  },
};

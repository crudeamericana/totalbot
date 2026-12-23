import { isInSrcFolder } from "../_utils/file-path.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

export const noLibFolder: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noLibFolder:
        "`src/lib` is not a home for code. Put it next to its owner: a module's `_utils/`, `src/server/`, `src/components/`, or the feature that uses it.",
    },
    schema: [],
  },
  create(context) {
    if (!isInSrcFolder(context.filename, "lib")) return {};
    return {
      Program(node) {
        context.report({ node, messageId: "noLibFolder" });
      },
    };
  },
};

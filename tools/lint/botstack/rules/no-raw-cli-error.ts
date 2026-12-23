import { keyName, nameOf } from "../_utils/ast.ts";
import { isInCliSource, normalizePath } from "../_utils/file-path.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const caughtErrorName = /^(?:e|err|error|cause|caught|exception)$/;

const isMember = (
  node: AstNode | undefined,
  object: string,
  property: string,
) =>
  node?.type === "MemberExpression" &&
  nameOf(node.object) === object &&
  keyName(node.property) === property;

export const noRawCliError: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noRawError:
        "In the CLI, throw `new SetupError({ step, userMessage, fix })` from `cli/src/errors.ts` so the formatter can print what / why / fix / resume.",
      noRawLog:
        "Do not print a caught error. Throw a `SetupError`, or pass the error to the formatter.",
      noProcessExit:
        "Only `cli/src/index.ts` may call `process.exit`. Throw a `SetupError` and let it handle the exit.",
    },
    schema: [],
  },
  create(context) {
    if (!isInCliSource(context.filename)) return {};
    const mayExit = normalizePath(context.filename).endsWith(
      "/cli/src/index.ts",
    );
    return {
      ThrowStatement(node) {
        const thrown = node.argument;
        const isRawError =
          thrown?.type === "NewExpression" && nameOf(thrown.callee) === "Error";
        if (isRawError) context.report({ node, messageId: "noRawError" });
      },
      CallExpression(node) {
        if (isMember(node.callee, "process", "exit") && !mayExit) {
          context.report({ node, messageId: "noProcessExit" });
        }
        const printsCaughtError =
          isMember(node.callee, "console", "error") &&
          (node.arguments ?? []).some((argument) =>
            caughtErrorName.test(nameOf(argument) ?? ""),
          );
        if (printsCaughtError) context.report({ node, messageId: "noRawLog" });
      },
    };
  },
};

import { allNodes, keyName, nameOf, valueNode } from "../_utils/ast.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const leakyProperties = new Set(["message", "stack", "cause"]);
// Without types, a leaky member counts only on a caught binding or an error-named variable.
const errorName = /^(?:e|err|error|cause|reason|ex|exception)$|(?:Error|Err)$/;

// `a.b.c` → `a`.
function rootIdentifier(node: AstNode | undefined): string | undefined {
  if (node?.type === "MemberExpression") return rootIdentifier(node.object);
  return node?.type === "Identifier" ? nameOf(node) : undefined;
}

// The error parameter of `promise.catch((error) => …)`, if the call is one.
function catchCallbackParam(node: AstNode): string | undefined {
  const isCatchCall =
    node.callee?.type === "MemberExpression" &&
    keyName(node.callee.property) === "catch";
  const callback = node.arguments?.[0];
  const isFunction =
    callback?.type === "ArrowFunctionExpression" ||
    callback?.type === "FunctionExpression";
  if (!isCatchCall || !isFunction) return undefined;
  const param = callback.params?.[0];
  return param?.type === "Identifier" ? nameOf(param) : undefined;
}

export const noDynamicClientErrorMessage: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noDynamicMessage:
        "Never put a caught error into a client message. Log the cause and return the error's `userMessage` (§5.12).",
    },
    schema: [],
  },
  create(context) {
    const caught: string[] = [];
    const isErrorLike = (name: string | undefined) =>
      name !== undefined && (caught.includes(name) || errorName.test(name));
    // `err.userMessage` is the safe field, so everything under it is skipped.
    const leaksCaughtError = (root: AstNode): boolean => {
      const safe = new Set(
        allNodes(root)
          .filter(
            (node) =>
              node.type === "MemberExpression" &&
              keyName(node.property) === "userMessage",
          )
          .flatMap((node) => allNodes(node)),
      );
      return allNodes(root).some((node) => {
        if (safe.has(node)) return false;
        const isLeakyMember =
          node.type === "MemberExpression" &&
          leakyProperties.has(keyName(node.property) ?? "") &&
          isErrorLike(rootIdentifier(node.object));
        const isCaughtVariable =
          node.type === "Identifier" && caught.includes(nameOf(node) ?? "");
        return isLeakyMember || isCaughtVariable;
      });
    };
    const forget = (name: string | undefined) => {
      if (name !== undefined) caught.splice(caught.lastIndexOf(name), 1);
    };
    return {
      CatchClause(node) {
        const name = nameOf(node.param);
        if (name !== undefined) caught.push(name);
      },
      "CatchClause:exit"(node) {
        forget(nameOf(node.param));
      },
      CallExpression(node) {
        const name = catchCallbackParam(node);
        if (name !== undefined) caught.push(name);
      },
      "CallExpression:exit"(node) {
        forget(catchCallbackParam(node));
      },
      NewExpression(node) {
        const isTrpcError =
          node.callee?.type === "Identifier" &&
          node.callee.name === "TRPCError";
        const options = node.arguments?.[0];
        if (!isTrpcError || options?.type !== "ObjectExpression") return;
        const message = (options.properties ?? []).find(
          (property) => keyName(property.key) === "message",
        );
        const messageValue = valueNode(message);
        if (messageValue && leaksCaughtError(messageValue)) {
          context.report({ node: messageValue, messageId: "noDynamicMessage" });
        }
      },
    };
  },
};

import { keyName, leadingText, nameOf, staticStrings } from "../_utils/ast.ts";
import { isInSrcFolder, isTestFile } from "../_utils/file-path.ts";
import type { AstNode, RuleModule } from "../_utils/rule-types.ts";

const absoluteUrl = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const ownApiPath = /\/(?:api|trpc)(?:\/|$)/;
const globalObjects = new Set(["window", "globalThis", "self"]);

function isFetchCall(node: AstNode): boolean {
  const callee = node.callee;
  if (callee?.type === "Identifier") return callee.name === "fetch";
  return (
    callee?.type === "MemberExpression" &&
    callee.object?.type === "Identifier" &&
    globalObjects.has(nameOf(callee.object) ?? "") &&
    keyName(callee.property) === "fetch"
  );
}

// A relative URL is same-origin; `${origin}/api/…` is too, though its host is dynamic.
function isOwnUrl(url: AstNode | undefined): boolean {
  const leading = leadingText(url);
  if (leading === undefined || url === undefined) return false;
  const startsWithExpression =
    leading === "" && (url.expressions?.length ?? 0) > 0;
  if (startsWithExpression) {
    return staticStrings(url).some((text) => ownApiPath.test(text));
  }
  return !absoluteUrl.test(leading);
}

export const noRawFetch: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      noRawFetch:
        "Do not `fetch` the app's own API from the UI. Call a tRPC procedure through the hooks in `~/trpc/react`.",
    },
    schema: [],
  },
  create(context) {
    const isUi =
      isInSrcFolder(context.filename, "app") ||
      isInSrcFolder(context.filename, "components");
    if (!isUi || isTestFile(context.filename)) return {};
    return {
      CallExpression(node) {
        if (isFetchCall(node) && isOwnUrl(node.arguments?.[0])) {
          context.report({ node, messageId: "noRawFetch" });
        }
      },
    };
  },
};

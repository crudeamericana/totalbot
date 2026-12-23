import { baseName, normalizePath } from "../_utils/file-path.ts";
import type { RuleModule } from "../_utils/rule-types.ts";

// A leading `_` marks a private folder; a leading `.` a dotfile or dot-folder (`.storybook`).
const kebabSegment = /^[_.]?[a-z0-9]+(?:-[a-z0-9]+)*$/;
const routeSegment =
  /^(?:\[\[?\.{0,3}[A-Za-z0-9_-]+\]?\]|\([A-Za-z0-9_-]+\)|@[A-Za-z0-9_-]+)$/;

// Only the path inside the repo is checked: the checkout folder is not ours to name.
function repoRelativeSegments(filename: string, cwd: string): string[] {
  const path = normalizePath(filename);
  const root = `${normalizePath(cwd).replace(/\/$/, "")}/`;
  if (path.startsWith(root)) return path.slice(root.length).split("/");
  const rootIndex = Math.max(
    path.lastIndexOf("/src/"),
    path.lastIndexOf("/tools/"),
  );
  if (rootIndex === -1) return [baseName(path)];
  return path.slice(rootIndex + 1).split("/");
}

// `.prettierrc.js` and `create.schema.ts` are checked token by token.
function fileNameTokens(fileName: string): string[] {
  const [first = "", ...rest] = fileName.split(".");
  return fileName.startsWith(".") ? rest : [first, ...rest];
}

export const kebabCaseFiles: RuleModule = {
  meta: {
    type: "problem",
    messages: {
      notKebabCase:
        "`{{segment}}` is not kebab-case. Rename it (for example `run-bot-turn.ts`). Next.js route segments like `[botId]`, `(app)` and `[...all]` are allowed.",
    },
    schema: [],
  },
  create(context) {
    const segments = repoRelativeSegments(context.filename, context.cwd);
    const badSegment =
      segments
        .slice(0, -1)
        .find(
          (segment) =>
            !kebabSegment.test(segment) && !routeSegment.test(segment),
        ) ??
      fileNameTokens(segments.at(-1) ?? "").find(
        (token) => !kebabSegment.test(token),
      );
    return {
      Program(node) {
        if (badSegment) {
          context.report({
            node,
            messageId: "notKebabCase",
            data: { segment: badSegment },
          });
        }
      },
    };
  },
};

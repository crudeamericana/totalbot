import type {
  RuleModule,
  SourceComment,
  SourceLocation,
} from "../_utils/rule-types.ts";

const defaultMax = 3;
const directive =
  /^(?:@ts-|eslint-|oxlint-|biome-ignore|prettier-ignore|globals?\b|istanbul\b|c8\b|v8\b)/;

const isDirective = (value: string) => directive.test(value.trim());

// A `/** */` block's value starts with the extra `*`; a plain `/* */` block's does not.
const isDocComment = (value: string) => value.startsWith("*");

// Prose lines only: `@param`, `@returns` and everything after the first tag are structured contract.
function countDocProseLines(value: string): number {
  const lines = value.split("\n").map((raw) =>
    raw
      .trim()
      .replace(/^\*\s?/, "")
      .trim(),
  );
  const tagIndex = lines.findIndex((line) => line.startsWith("@"));
  const prose = tagIndex === -1 ? lines : lines.slice(0, tagIndex);
  return prose.filter((line) => line.length > 0).length;
}

export const noLargeComments: RuleModule = {
  meta: {
    type: "suggestion",
    messages: {
      tooLarge:
        "Comment spans {{count}} lines (limit {{max}}). Keep only the why; rename or extract code so it explains itself.",
    },
    schema: [
      {
        type: "object",
        properties: { max: { type: "integer", minimum: 1 } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const max = context.options[0]?.max ?? defaultMax;
    return {
      Program(node) {
        const report = (loc: SourceLocation, count: number) =>
          context.report({
            node,
            loc,
            messageId: "tooLarge",
            data: { count, max },
          });

        const lines = context.sourceCode.getLines();
        const isTrailing = (comment: SourceComment) =>
          (lines[comment.loc.start.line - 1] ?? "")
            .slice(0, comment.loc.start.column)
            .trim() !== "";
        // Consecutive own-line `//` comments are one comment.
        const lineRuns: SourceComment[][] = [];
        for (const comment of context.sourceCode.getAllComments()) {
          // A trailing `// note` after code ends any run instead of joining it.
          if (comment.type === "Line" && isTrailing(comment)) {
            lineRuns.push([]);
            continue;
          }
          if (comment.type === "Line" && !isDirective(comment.value)) {
            const run = lineRuns.at(-1);
            const previous = run?.at(-1);
            const continuesRun =
              previous !== undefined &&
              comment.loc.start.line === previous.loc.start.line + 1;
            if (run && continuesRun) run.push(comment);
            else lineRuns.push([comment]);
            continue;
          }
          if (comment.type !== "Block" || isDirective(comment.value)) continue;
          const count = isDocComment(comment.value)
            ? countDocProseLines(comment.value)
            : comment.loc.end.line - comment.loc.start.line + 1;
          if (count > max) report(comment.loc, count);
        }
        for (const run of lineRuns) {
          const first = run[0];
          const last = run.at(-1);
          if (first && last && run.length > max) {
            report({ start: first.loc.start, end: last.loc.end }, run.length);
          }
        }
      },
    };
  },
};

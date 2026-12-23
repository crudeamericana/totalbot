import { z } from "zod";
import { selectionSchema, type Selection } from "../../src/prune/selection.ts";

const selectionArgumentSchema = z
  .string()
  .transform((text, context) => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: "custom", message: "isn't valid JSON" });
      return z.NEVER;
    }
  })
  .pipe(selectionSchema);

/** Parses check-pruned's argument; on failure, one line per problem naming the field and the value given. */
export function parseSelectionArgument(
  text: string,
): { ok: true; selection: Selection } | { ok: false; problems: string[] } {
  const parsed = selectionArgumentSchema.safeParse(text, {
    reportInput: true,
  });
  if (parsed.success) return { ok: true, selection: parsed.data };
  return {
    ok: false,
    problems: parsed.error.issues.map((issue) => {
      const field =
        issue.path.length === 0 ? "the selection" : issue.path.join(".");
      if (issue.path.length === 0) return `${field}: ${issue.message}`;
      const given =
        issue.input === undefined
          ? "missing"
          : `got ${JSON.stringify(issue.input)}`;
      return `${field}: ${issue.message} (${given})`;
    }),
  };
}

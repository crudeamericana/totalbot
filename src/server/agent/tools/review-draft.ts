import "server-only";
import { tool } from "ai";
import { z } from "zod";

// Inspired by ai-slop-lint's advisory approach (MIT/Apache-2.0). These small
// rules are independent implementations, not authorship detection or rewrites.
const rules = [
  {
    pattern: /^\s*(?:great question|absolutely|certainly)[!,.\s]/i,
    note: "Consider starting with the answer rather than stock agreement.",
  },
  {
    pattern:
      /\b(?:in today's fast-paced world|in a rapidly evolving landscape|game[- ]chang(?:er|ing)|unlock the potential)\b/i,
    note: "Replace generic promotion with a specific useful fact, or cut it.",
  },
  {
    pattern:
      /\b(?:it's worth noting|it is important to note|it should be noted)\b/i,
    note: "Consider stating the point directly.",
  },
  {
    pattern: /\b(?:in conclusion|to summarize|as previously mentioned)\b/i,
    note: "Cut a recap if it duplicates the useful answer.",
  },
  {
    pattern: /\b(?:not just|isn't just)\b[^.\n]{1,80}\b(?:but also|it's)\b/i,
    note: "Check whether the contrast adds meaning or is a stock construction.",
  },
];

function prose(value: string) {
  return value
    .split(/\r?\n/)
    .reduce<{ fence: boolean; lines: string[] }>(
      (state, line) => {
        if (/^\s*(?:```|~~~)/.test(line)) {
          state.fence = !state.fence;
          return state;
        }
        if (!state.fence && !/^\s*>/.test(line))
          state.lines.push(
            line
              .replace(/`[^`\n]*`/g, " ")
              .replace(/https?:\/\/[^\s<>]+/g, " "),
          );
        return state;
      },
      { fence: false, lines: [] },
    )
    .lines.join("\n");
}

function preservedTokens(value: string) {
  // Check observable anchors only. Not a semantic entailment or source verifier.
  return [
    ...value.matchAll(
      /https?:\/\/[^\s<>\])]+|`[^`\n]+`|\b\d+(?:[.,]\d+)*(?:\s?(?:%|GB|GiB|MB|USD|ms|kg|km))?|\b(?:not|never|no)\b/gi,
    ),
  ].map((match) =>
    /^(?:not|never|no)$/i.test(match[0]!) ? match[0]!.toLowerCase() : match[0]!,
  );
}

export function reviewDraft(draft: string, original?: string) {
  const visible = prose(draft);
  if (visible.trim().split(/\s+/).length < 40 && !original)
    return {
      notes: [],
      missingAnchors: [],
      disclaimer: "Short chats do not need a style scan.",
    };
  const notes = rules.flatMap(({ pattern, note }) =>
    pattern.test(visible) ? [note] : [],
  );
  if ((visible.match(/[—–]/g) ?? []).length > 3)
    notes.push(
      "Check whether repeated dashes could be replaced with shorter, more natural sentences.",
    );
  const remaining = new Map<string, number>();
  for (const token of preservedTokens(draft))
    remaining.set(token, (remaining.get(token) ?? 0) + 1);
  const missingAnchors: string[] = [];
  if (original)
    for (const token of preservedTokens(original)) {
      const count = remaining.get(token) ?? 0;
      if (count) remaining.set(token, count - 1);
      else if (missingAnchors.length < 12) missingAnchors.push(token);
    }
  return {
    notes: notes.slice(0, 8),
    missingAnchors,
    disclaimer:
      "Advisory only: check intended changes, false positives and facts yourself. No automatic rewrite or AI-authorship score.",
  };
}
export const reviewDraftTool = () =>
  tool({
    description:
      "Optional local style and observable fact-anchor check for a substantial user-requested draft or revision. Skip ordinary chats. No external call, rewrite or fact verification.",
    inputSchema: z.object({
      draft: z.string().min(1).max(16000),
      original: z.string().max(16000).optional(),
    }),
    execute: async ({ draft, original }) => reviewDraft(draft, original),
  });

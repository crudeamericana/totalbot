"use client";

import { Streamdown } from "streamdown";

import { cx } from "~/design-system/lib/cx";

// Streamdown's own elements carry shadcn classes this app does not define; plain tags styled from here instead.
const plainElements = {
  p: "p",
  a: "a",
  strong: "strong",
  em: "em",
  ul: "ul",
  ol: "ol",
  li: "li",
  h1: "h3",
  h2: "h3",
  h3: "h4",
  h4: "h4",
  h5: "h4",
  h6: "h4",
  blockquote: "blockquote",
  hr: "hr",
  table: "table",
  thead: "thead",
  tbody: "tbody",
  tr: "tr",
  th: "th",
  td: "td",
} as const;

const prose = cx(
  "min-w-0 text-body-lg text-ink [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
  "[&_p]:my-3 [&_strong]:font-semibold [&_em]:italic",
  "[&_a]:text-action-ink [&_a]:underline [&_a]:decoration-action-line [&_a]:underline-offset-2 [&_a:hover]:decoration-action-ink",
  "[&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-heading [&_h4]:mt-5 [&_h4]:mb-2 [&_h4]:text-body-lg [&_h4]:font-semibold",
  "[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li]:pl-1 [&_li::marker]:text-ink-tertiary",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-4 [&_blockquote]:text-ink-secondary",
  "[&_hr]:my-6 [&_hr]:border-line",
  "[&_:not(pre)>code]:rounded-inner [&_:not(pre)>code]:bg-wash [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-code",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-box [&_pre]:border [&_pre]:border-line [&_pre]:bg-sunken [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-code",
  "[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_table]:text-body [&_th]:border-b [&_th]:border-line-strong [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_td]:border-b [&_td]:border-line [&_td]:px-2 [&_td]:py-1.5",
);

/** A reply's text as markdown, finishing unterminated syntax while it streams and fading new words in. */
export function MessageMarkdown({
  text,
  streaming,
}: {
  text: string;
  streaming: boolean;
}) {
  return (
    <Streamdown
      className={prose}
      components={plainElements}
      controls={false}
      linkSafety={{ enabled: false }}
      animated={{ animation: "fadeIn", duration: 180, sep: "word" }}
      isAnimating={streaming}
    >
      {text}
    </Streamdown>
  );
}

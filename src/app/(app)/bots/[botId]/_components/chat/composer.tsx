"use client";

import {
  toLabel,
  TokenInput,
  TokenInputEditor,
  type createTokenInputController,
} from "@ui-sdk/react/token-input";
import { useState } from "react";

import { composerInput } from "~/app/(app)/bots/[botId]/_components/chat/composer.schema";
import {
  quotePreview,
  withQuote,
} from "~/app/(app)/bots/[botId]/_utils/reply-quote";
import { IconButton } from "~/design-system/components/button";
import { Tooltip } from "~/design-system/components/tooltip";
import { cx } from "~/design-system/lib/cx";
import {
  IconArrowUp,
  IconReply,
  IconStop,
  IconXmark,
} from "~/design-system/icons";

/**
 * Where you write to the bot: one rounded field with its button inside. Enter sends and Shift+Enter starts a
 * new line (the token input's own keys); while a reply streams the button stops it, as Escape does.
 * A reply shows what it quotes above the field until it is sent or dismissed.
 */
export function Composer({
  botName,
  busy,
  streaming,
  stopping,
  onSend,
  onStop,
  prompt,
  replyTo,
  onCancelReply,
}: {
  botName: string;
  busy: boolean;
  streaming: boolean;
  stopping: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** The field's controller, held by the chat so a Reply can focus it. */
  prompt: ReturnType<typeof createTokenInputController>;
  /** The message being replied to, quoted with what you send. */
  replyTo: string | null;
  onCancelReply: () => void;
}) {
  const [empty, setEmpty] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  const send = () => {
    if (busy) return;
    const parsed = composerInput.safeParse({ text: prompt.getLabel() });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? null);
      return;
    }
    setProblem(null);
    onSend(
      replyTo === null
        ? parsed.data.text
        : withQuote(replyTo, parsed.data.text),
    );
    onCancelReply();
    prompt.clear();
  };

  return (
    <div className="shrink-0 pb-4">
      {/* The same column as the thread, padding included, so the field lines up with the messages above it. */}
      <div className="mx-auto flex w-full max-w-page-narrow flex-col gap-1.5 px-4 sm:px-6">
        {replyTo === null ? null : (
          <div className="flex items-center gap-2 pl-4 text-label text-ink-secondary">
            <IconReply className="size-3.5 shrink-0" />
            <p className="min-w-0 flex-1 truncate">
              Replying to{" "}
              <span className="text-ink-tertiary">{quotePreview(replyTo)}</span>
            </p>
            <Tooltip content="Cancel reply">
              <IconButton
                size="xs"
                aria-label="Cancel reply"
                onMouseDown={(event) => event.preventDefault()}
                onClick={onCancelReply}
              >
                <IconXmark />
              </IconButton>
            </Tooltip>
          </div>
        )}
        <TokenInput
          controller={prompt}
          onSubmit={send}
          onValueChange={(value) => {
            setEmpty(toLabel(value).trim() === "");
            setProblem(null);
          }}
        >
          <div
            // Quieter than the design system's field focus: in a chat the field holds focus most of the time,
            // so its edge only lifts a step instead of lighting up.
            className={cx(
              "flex cursor-text items-end gap-2 rounded-3xl border border-line-strong bg-surface py-1.5 pr-1.5 pl-4 shadow-low transition-colors duration-100 focus-within:border-ink-tertiary",
              problem !== null &&
                "border-critical focus-within:border-critical",
            )}
            onClick={() => prompt.focus({ at: "end" })}
          >
            <TokenInputEditor
              aria-label={`Message ${botName}`}
              aria-invalid={problem !== null || undefined}
              aria-describedby={
                problem !== null ? "composer-problem" : undefined
              }
              placeholder={`Message ${botName}`}
              className="max-h-48 min-h-6 flex-1 overflow-y-auto py-1 text-body-lg break-words whitespace-pre-wrap text-ink outline-none data-empty:before:pointer-events-none data-empty:before:text-ink-tertiary data-empty:before:content-[attr(aria-placeholder)]"
            />
            {streaming ? (
              <Tooltip content="Stop (Esc)">
                <IconButton
                  size="md"
                  aria-label="Stop"
                  className="rounded-full"
                  loading={stopping}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={onStop}
                >
                  <IconStop />
                </IconButton>
              </Tooltip>
            ) : (
              <Tooltip content="Send">
                <IconButton
                  size="md"
                  variant="primary"
                  aria-label="Send"
                  className="rounded-full"
                  disabled={busy || empty}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={send}
                >
                  <IconArrowUp />
                </IconButton>
              </Tooltip>
            )}
          </div>
        </TokenInput>
        {problem !== null ? (
          <p
            id="composer-problem"
            role="alert"
            className="pl-1 text-caption text-critical-ink"
          >
            {problem}
          </p>
        ) : null}
      </div>
    </div>
  );
}

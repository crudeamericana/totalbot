"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Input } from "~/design-system/components/input";
import { Tooltip } from "~/design-system/components/tooltip";
import { botName } from "~/server/bots/bot-name.schema";
import { useTRPC } from "~/trpc/react";

/**
 * The bot's name under its avatar. Clicking it turns it into a field: Enter or leaving the field saves,
 * Escape puts the name back. A name the person already uses is refused under the field.
 */
export function NameEditor({ bot }: { bot: ChatBot }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const rename = useMutation(
    trpc.bots.update.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries(trpc.bots.list.queryFilter());
        setDraft(null);
      },
      // A taken name is about what was typed, so it shows under the field.
      onError: (error) => {
        if (error.data?.code === "CONFLICT")
          return setProblem(error.data.userMessage ?? null);
        showFailure(error);
      },
    }),
  );
  const close = () => {
    setDraft(null);
    setProblem(null);
  };
  const save = () => {
    if (draft === null || rename.isPending) return;
    if (draft.trim() === bot.name) return close();
    const parsed = botName.safeParse(draft);
    if (!parsed.success)
      return setProblem(parsed.error.issues[0]?.message ?? null);
    rename.mutate({
      botId: bot.id,
      name: parsed.data,
      palette: bot.palette,
      shape: bot.shape,
    });
  };

  if (draft === null)
    return (
      <Tooltip content="Rename">
        <button
          type="button"
          className="rounded-control px-2 text-heading text-ink hover:bg-wash focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
          onClick={() => setDraft(bot.name)}
        >
          <span className="sr-only">Rename </span>
          {bot.name}
        </button>
      </Tooltip>
    );
  return (
    <div className="flex w-full max-w-60 flex-col items-center gap-1">
      <Input
        autoFocus
        aria-label="Bot name"
        aria-invalid={problem !== null || undefined}
        aria-describedby={problem !== null ? "rename-problem" : undefined}
        value={draft}
        disabled={rename.isPending}
        className="text-center"
        onChange={(event) => {
          setDraft(event.target.value);
          setProblem(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") save();
          if (event.key === "Escape") {
            event.stopPropagation();
            close();
          }
        }}
        onBlur={save}
      />
      {problem !== null ? (
        <p
          id="rename-problem"
          role="alert"
          className="text-caption text-critical-ink"
        >
          {problem}
        </p>
      ) : null}
    </div>
  );
}

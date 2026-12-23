"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { ConfirmDialog } from "~/design-system/components/confirm-dialog";
import { toast } from "~/design-system/lib/toast";
import { useTRPC } from "~/trpc/react";

/**
 * Asks before deleting a bot, which cannot be undone, so its name must be typed. Once it is gone the
 * page moves to your main bot, or to the start when it was your last.
 */
export function DeleteBotDialog({
  bot,
  open,
  onOpenChange,
}: {
  bot: ChatBot;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const name = bot.name;
  const removeBot = useMutation(
    trpc.bots.remove.mutationOptions({
      onSuccess: async ({ nextBotId }) => {
        router.push(nextBotId === null ? "/" : `/bots/${nextBotId}`);
        toast.success(`${name} deleted`);
        await queryClient.invalidateQueries(trpc.bots.list.queryFilter());
      },
      onError: showFailure,
    }),
  );

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Delete ${name}?`}
      description="Its chat, routines, triggers and memory are deleted with it. This can't be undone."
      confirmLabel="Delete"
      tone="critical"
      confirmText={name}
      onConfirm={() => removeBot.mutateAsync({ botId: bot.id })}
    />
  );
}

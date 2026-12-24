"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Button } from "~/design-system/components/button";
import { useTRPC } from "~/trpc/react";

export function StartAssistant() {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const active = useRef(false);
  const start = useMutation(
    trpc.bots.start.mutationOptions({
      onSuccess: async (bot) => {
        router.replace(`/bots/${bot.id}`);
        await queryClient.invalidateQueries(trpc.bots.list.queryFilter());
      },
      onError: (error) => {
        active.current = false;
        showFailure(error);
      },
    }),
  );
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-5 text-center">
      <BotAvatar palette="teal" shape="rocket" state="idle" size={120} />
      <h1 className="text-3xl font-semibold text-ink">Meet ZipBot.</h1>
      <p className="text-body text-ink-secondary">
        One assistant for your everyday work. Tell it what you need, in your own
        words. No setup quiz or customization required.
      </p>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        loading={start.isPending}
        onClick={() => {
          if (active.current) return;
          active.current = true;
          start.mutate();
        }}
      >
        Start ZipBot
      </Button>
      <p className="text-caption text-ink-tertiary">
        Free software. Your model or computer provider may charge for usage.
      </p>
    </div>
  );
}

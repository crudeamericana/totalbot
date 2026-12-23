"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Button } from "~/design-system/components/button";
import { ConfirmDialog } from "~/design-system/components/confirm-dialog";
import { toast } from "~/design-system/lib/toast";
import type { ChannelId } from "~/generated/prisma/enums";
import { useTRPC } from "~/trpc/react";

/** A connected channel's account and what to do with it, and Disconnect behind a confirm. */
export function ConnectedChannel({
  channel,
  name,
  label,
  detail,
}: {
  channel: ChannelId;
  /** The channel as people know it: "Slack", "iMessage", "Telegram". */
  name: string;
  label: string;
  detail: string;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const disconnect = useMutation(
    trpc.channels.disconnect.mutationOptions({
      onSuccess: async () => {
        toast.success(`${name} disconnected.`);
        await queryClient.invalidateQueries(trpc.channels.list.queryFilter());
      },
      onError: showFailure,
    }),
  );

  return (
    <div className="flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate text-body text-ink">{label}</p>
        {detail === "" ? null : (
          <p className="text-label text-pretty text-ink-secondary">{detail}</p>
        )}
      </div>
      <ConfirmDialog
        title={`Disconnect ${name}?`}
        description={`Your bots stop answering you on ${name}. You can connect it again any time.`}
        confirmLabel="Disconnect"
        tone="critical"
        onConfirm={() => disconnect.mutateAsync({ channel })}
        trigger={<Button size="sm">Disconnect</Button>}
      />
    </div>
  );
}

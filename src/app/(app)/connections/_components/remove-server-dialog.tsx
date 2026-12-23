"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import {
  ConfirmDialog,
  type ConfirmDialogProps,
} from "~/design-system/components/confirm-dialog";
import { useTRPC, type RouterOutputs } from "~/trpc/react";

/** The server a Remove server dialog asks about: one of your apps from `listAccounts`. */
export type RemovableServer = Pick<
  RouterOutputs["connections"]["listAccounts"]["apps"][number],
  "slug" | "name"
>;

/**
 * Asks before removing a custom MCP server, which takes its accounts with it. Its card is gone by
 * the time the dialog closes, so the dialog lives in the grid and `finalFocus` names where focus goes.
 */
export function RemoveServerDialog({
  server,
  open,
  onOpenChange,
  finalFocus,
}: {
  server: RemovableServer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: ConfirmDialogProps["finalFocus"];
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const removeServer = useMutation(
    trpc.connections.removeCustomMcp.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(
          trpc.connections.listAccounts.queryFilter(),
        ),
      onError: showFailure,
    }),
  );

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Remove ${server.name}?`}
      description="Your bots will lose its tools."
      confirmLabel="Remove"
      tone="critical"
      finalFocus={finalFocus}
      onConfirm={() => removeServer.mutateAsync({ slug: server.slug })}
    />
  );
}

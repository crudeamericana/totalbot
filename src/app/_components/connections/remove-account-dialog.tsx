"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import {
  ConfirmDialog,
  type ConfirmDialogProps,
} from "~/design-system/components/confirm-dialog";
import { useTRPC } from "~/trpc/react";

/**
 * Asks before removing an account; the account leaves your apps once Composio has deleted it. Its
 * row is gone by the time the dialog closes, so `finalFocus` names where focus goes instead.
 */
export function RemoveAccountDialog({
  account,
  open,
  onOpenChange,
  finalFocus,
}: {
  account: { id: string; label: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: ConfirmDialogProps["finalFocus"];
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const disconnect = useMutation(
    trpc.connections.disconnect.mutationOptions({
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
      title={`Remove ${account.label}?`}
      description="Your bots will stop using it."
      confirmLabel="Remove"
      tone="critical"
      finalFocus={finalFocus}
      onConfirm={() => disconnect.mutateAsync({ accountId: account.id })}
    />
  );
}

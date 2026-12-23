"use client";

import { useMutation } from "@tanstack/react-query";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { useTRPC } from "~/trpc/react";

/**
 * Starts a connect (or a Reconnect) and sends the person to Composio's page. `leaving` stays true
 * after success, while the browser leaves, so the button keeps its spinner.
 */
export const useConnect = () => {
  const trpc = useTRPC();
  const showFailure = useShowFailure();
  const connect = useMutation(
    trpc.connections.connect.mutationOptions({
      onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl),
      onError: showFailure,
    }),
  );
  return {
    connect: connect.mutate,
    leaving: connect.isPending || connect.isSuccess,
  };
};

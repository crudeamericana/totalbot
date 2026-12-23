"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { z } from "zod";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { readConnectReturn } from "~/app/_utils/connect-return";
import { toast } from "~/design-system/lib/toast";
import { listToolkitsOutput } from "~/server/api/routers/connections/list-toolkits.schema";
import { useTRPC } from "~/trpc/react";

// The catalog is cached as pages on the Connections page and may be a single page elsewhere.
const cachedCatalog = z.union([
  z.object({ pages: z.array(listToolkitsOutput) }),
  listToolkitsOutput.transform((page) => ({ pages: [page] })),
]);

/**
 * Handles the return from Composio's connect page (see `readConnectReturn`): it finishes the
 * connect, refreshes your apps, says how it went, and drops the parameters by going to `returnPath`.
 * `onConnected` runs once an app is connected, for the page's own way of marking it.
 */
export const useFinishConnect = (
  returnPath: string,
  onConnected?: () => void,
) => {
  const trpc = useTRPC();
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const started = useRef(false);
  const refreshAccounts = () =>
    queryClient.invalidateQueries(trpc.connections.listAccounts.queryFilter());
  const { mutate: finishConnect } = useMutation(
    trpc.connections.finishConnect.mutationOptions({
      onError: showFailure,
      onSettled: refreshAccounts,
    }),
  );
  const connectReturn = readConnectReturn(params);

  // Only a name we know goes in a toast: the URL's own text could say anything.
  const appName = (slug: string) => {
    const yours = queryClient.getQueryData(
      trpc.connections.listAccounts.queryKey(),
    )?.apps;
    const catalog = queryClient
      .getQueriesData({ queryKey: trpc.connections.listToolkits.pathKey() })
      .flatMap(([, data]) => cachedCatalog.safeParse(data).data?.pages ?? [])
      .flatMap((page) => page.items);
    return [...(yours ?? []), ...catalog].find((app) => app.slug === slug)
      ?.name;
  };

  // Composio's redirect is the only signal a connect ended, so this runs once on arrival. The ref
  // stops StrictMode's second effect from finishing twice; replace drops the parameters from history.
  useEffect(() => {
    if (connectReturn.kind === "none" || started.current) return;
    started.current = true;
    router.replace(returnPath);
    // An unnamed return (a custom server's sign-in) names no app to toast; refreshing shows how it went.
    if (
      connectReturn.kind === "unreadable" ||
      connectReturn.kind === "unnamed"
    ) {
      void refreshAccounts();
      return;
    }
    if (connectReturn.kind === "failed") {
      void refreshAccounts();
      const name = appName(connectReturn.toolkit);
      if (name !== undefined)
        toast.error(`${name} wasn't connected. Try again.`);
      return;
    }
    const { toolkit, input } = connectReturn;
    // The mutation's onSettled has refreshed your apps by now, so a new app's name is known.
    finishConnect(input, {
      onSuccess: () => {
        const name = appName(toolkit);
        if (name !== undefined) toast.success(`${name} connected`);
        onConnected?.();
      },
    });
  });
};

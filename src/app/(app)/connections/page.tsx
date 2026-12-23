import { redirect } from "next/navigation";

import { AppGrid } from "~/app/(app)/connections/_components/app-grid";
import {
  toolkitPages,
  toolkitsInput,
} from "~/app/(app)/connections/_utils/toolkit-query";
import { Page } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { HydrateClient, prefetch, prefetchInfinite, trpc } from "~/trpc/server";

export default async function ConnectionsPage() {
  const session = await getSession();
  if (session === null) redirect("/");
  await Promise.all([
    prefetch(trpc.connections.listAccounts.queryOptions()),
    prefetchInfinite(
      trpc.connections.listToolkits.infiniteQueryOptions(
        toolkitsInput(""),
        toolkitPages,
      ),
    ),
  ]);

  return (
    <HydrateClient>
      <main>
        <Page>
          <AppGrid />
        </Page>
      </main>
    </HydrateClient>
  );
}

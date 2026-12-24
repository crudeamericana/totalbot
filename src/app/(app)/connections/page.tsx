import { redirect } from "next/navigation";

import { AppGrid } from "~/app/(app)/connections/_components/app-grid";
import {
  toolkitPages,
  toolkitsInput,
} from "~/app/(app)/connections/_utils/toolkit-query";
import { Page, PageHeader } from "~/design-system/components/page";
import { env } from "~/env";
import { getSession } from "~/server/better-auth/server";
import { HydrateClient, prefetch, prefetchInfinite, trpc } from "~/trpc/server";

export default async function ConnectionsPage() {
  const session = await getSession();
  if (session === null) redirect("/");
  if (!env.COMPOSIO_API_KEY) {
    return (
      <main>
        <Page width="narrow">
          <PageHeader
            title="Connect apps"
            description="You can use ZipBot without connecting any apps."
          />
          <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
            <h2 className="text-heading text-ink">
              Set up your apps (optional)
            </h2>
            <p>
              1.{" "}
              <a
                className="underline"
                href="https://dashboard.composio.dev/~/project/api-keys"
                target="_blank"
                rel="noreferrer"
              >
                Open Composio to sign in or create an account
              </a>
              .
            </p>
            <p>
              2. If you own this deployment, set your Composio API key privately
              in its environment settings, then redeploy. For a local install
              set it in your private .env and restart.
            </p>
            <p>
              3. Come back here and connect Gmail or Google Calendar, then ask
              ZipBot to read labels or upcoming events. ZipBot cannot send or
              change things in connected apps.
            </p>
            <p className="text-caption text-ink-secondary">
              Never paste a key into chat. Provider plans and limits apply.
            </p>
          </section>
        </Page>
      </main>
    );
  }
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

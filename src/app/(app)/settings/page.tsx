import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { ChannelList } from "~/app/(app)/settings/_components/channel-list";
import { Button } from "~/design-system/components/button";
import { Page, PageHeader, PageSection } from "~/design-system/components/page";
import { auth } from "~/server/better-auth";
import { getSession } from "~/server/better-auth/server";
import { HydrateClient, prefetch, trpc } from "~/trpc/server";

const signOut = async () => {
  "use server";
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ slack?: string | string[] }>;
}) {
  const session = await getSession();
  if (session === null) redirect("/");
  await prefetch(trpc.channels.list.queryOptions());
  const { slack } = await searchParams;

  return (
    <HydrateClient>
      <main>
        <Page width="narrow">
          <PageHeader
            title="Settings"
            actions={
              <form action={signOut}>
                <Button type="submit" variant="ghost">
                  Sign out
                </Button>
              </form>
            }
          />
          <PageSection
            title="Channels"
            description="Talk to your bots from the apps you already use."
          >
            <ChannelList returnedFromSlack={slack === "done"} />
          </PageSection>
        </Page>
      </main>
    </HydrateClient>
  );
}

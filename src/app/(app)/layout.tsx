import { redirect } from "next/navigation";

import { Rail } from "~/app/(app)/_components/rail";
import { getSession } from "~/server/better-auth/server";
import { HydrateClient, prefetch, trpc } from "~/trpc/server";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  if (session === null) redirect("/");
  await prefetch(trpc.bots.list.queryOptions());
  return (
    <HydrateClient>
      <div className="flex min-h-dvh">
        <Rail
          user={{
            name: session.user.name,
            email: session.user.email,
            image: session.user.image,
          }}
        />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </HydrateClient>
  );
}

import { redirect } from "next/navigation";

import { SignInForm } from "~/app/_components/sign-in-form";
import { Page, PageHeader } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { findMainBot } from "~/server/bots/_utils/find-main-bot";
import { db } from "~/server/db";

export default async function Home() {
  const session = await getSession();

  if (session) {
    const mainBot = await findMainBot(db, session.user.id);
    redirect(mainBot === null ? "/bots/new" : `/bots/${mainBot.id}`);
  }

  return (
    <main className="flex min-h-dvh flex-col justify-center">
      <Page width="narrow">
        <PageHeader
          className="justify-center text-center"
          title="Totalbot"
          description="Your AI agents, connected to your computer. Sign in or create an account to start."
        />
        <SignInForm />
      </Page>
    </main>
  );
}

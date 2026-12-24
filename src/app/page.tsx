import { redirect } from "next/navigation";

import { SignInForm } from "~/app/_components/sign-in-form";
import { Page, PageHeader } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { findMainBot } from "~/server/bots/_utils/find-main-bot";
import { db } from "~/server/db";
import { status as modelStatus } from "~/server/model-access/service";

export default async function Home() {
  const session = await getSession();

  if (session) {
    const model = await modelStatus(db, session.user.id);
    if (model.mode === "free" && !model.connected) redirect("/model");
    const mainBot = await findMainBot(db, session.user.id);
    redirect(mainBot === null ? "/bots/new" : `/bots/${mainBot.id}`);
  }

  return (
    <main className="flex min-h-dvh flex-col justify-center">
      <Page width="narrow">
        <PageHeader
          className="justify-center text-center"
          title="ZipBot"
          description="Your AI assistant, ready to work. Sign in or create an account to get started."
        />
        <SignInForm />
      </Page>
    </main>
  );
}

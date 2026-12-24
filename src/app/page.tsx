import { redirect } from "next/navigation";

import { SignInForm } from "~/app/_components/sign-in-form";
import { Page, PageHeader } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { findMainBot } from "~/server/bots/_utils/find-main-bot";
import { db } from "~/server/db";
import { env } from "~/env";
import { status as modelStatus } from "~/server/model-access/service";

export default async function Home() {
  const session = await getSession();

  if (session) {
    const model = await modelStatus(db, session.user.id);
    if (model.mode === "free" && !model.connected) redirect("/model");
    if (model.mode === "local" && !model.connected) redirect("/model/local");
    const mainBot = await findMainBot(db, session.user.id);
    redirect(mainBot === null ? "/bots/new" : `/bots/${mainBot.id}`);
  }

  const freeStarter =
    env.ZIPBOT_MODEL_MODE === "openrouter_free" ||
    env.ZIPBOT_MODEL_MODE === "ollama_local";
  return (
    <main className="flex min-h-dvh flex-col justify-center">
      <Page width="narrow">
        <PageHeader
          className="justify-center text-center"
          title="ZipBot"
          description={
            freeStarter
              ? "Your free AI assistant. Create your private ZipBot account, then choose Quick Start, your own key, or local setup."
              : "Your AI assistant, ready to work. Sign in or create an account to get started."
          }
        />
        <SignInForm freeStarter={freeStarter} />
      </Page>
    </main>
  );
}

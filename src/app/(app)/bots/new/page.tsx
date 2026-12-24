import { redirect } from "next/navigation";
import { StartAssistant } from "~/app/(app)/_components/start-assistant";
import { getSession } from "~/server/better-auth/server";
import { findMainBot } from "~/server/bots/_utils/find-main-bot";
import { db } from "~/server/db";

export default async function NewBotPage() {
  const session = await getSession();
  if (!session) redirect("/");
  const main = await findMainBot(db, session.user.id);
  if (main) redirect(`/bots/${main.id}`);
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-10">
      <StartAssistant />
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "~/design-system/components/button";
import { Page, PageHeader } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { findMainBot } from "~/server/bots/_utils/find-main-bot";
import { db } from "~/server/db";

export default async function SetupPage() {
  const session = await getSession();
  if (!session) redirect("/");
  const assistant = await findMainBot(db, session.user.id);
  return (
    <main>
      <Page width="narrow">
        <PageHeader
          title="Get started"
          description="Start chatting now. Everything else is optional and can wait."
        />
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <h2 className="text-heading text-ink">Your AI</h2>
          <p>
            Quick Start with free AI, use your own key, or run on your own
            computer.
          </p>
          <Button render={<Link href="/model" />}>Choose AI</Button>
        </section>
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <h2 className="text-heading text-ink">1. Say hello</h2>
          <p className="text-body text-ink-secondary">
            Tell ZipBot what you want done. You do not need to create more bots
            or configure a personality.
          </p>
          <Button
            variant="primary"
            render={
              <Link href={assistant ? `/bots/${assistant.id}` : "/bots/new"} />
            }
          >
            {assistant ? "Open your assistant" : "Start ZipBot"}
          </Button>
        </section>
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <h2 className="text-heading text-ink">
            2. Connect a computer (optional)
          </h2>
          <p className="text-body text-ink-secondary">
            Use your own Linux computer or an InstaBox cloud computer if you
            want ZipBot to work with files. You approve each file operation
            first.
          </p>
          <Button render={<Link href="/computer" />}>Connect computer</Button>
        </section>
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <h2 className="text-heading text-ink">
            3. Connect your apps (optional)
          </h2>
          <p className="text-body text-ink-secondary">
            Connect Gmail to view labels or Google Calendar to see upcoming
            events with your approval. ZipBot cannot send or change anything in
            these apps yet.
          </p>
          <Button render={<Link href="/connections" />}>
            View connections
          </Button>
          <Button render={<Link href="/app-actions" />}>App approvals</Button>
        </section>
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <h2 className="text-heading text-ink">4. Keep track of work</h2>
          <p className="text-body text-ink-secondary">
            Ask ZipBot for a reminder or routine in chat. Activity shows
            schedules, approvals, and completed work in one place.
          </p>
          <Button render={<Link href="/activity" />}>View activity</Button>
        </section>
        <section className="space-y-2 rounded-xl border border-line bg-surface p-4">
          <h2 className="text-heading text-ink">Dedicated agent email</h2>
          <p className="text-body text-ink-secondary">
            Optional. Get your own inbox through AgentMail, connect it, and view
            recent incoming-mail details. Optional sending uses an approved
            address list and a review step for each message.
          </p>
          <Button render={<Link href="/agent-mail" />}>
            Set up agent email
          </Button>
        </section>
      </Page>
    </main>
  );
}

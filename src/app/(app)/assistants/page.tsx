import Link from "next/link";
import { redirect } from "next/navigation";
import { AssistantDirectory } from "~/app/(app)/_components/assistant-directory";
import { getSession } from "~/server/better-auth/server";
import { Page, PageHeader } from "~/design-system/components/page";

export default async function AssistantsPage() {
  if (!(await getSession())) redirect("/");
  return (
    <main>
      <Page width="narrow">
        <PageHeader
          title="Your assistants"
          description="ZipBot is your main assistant. Extra assistants are optional; ask ZipBot for a second opinion from one."
        />
        <AssistantDirectory />
        <Link href="/delegations" className="underline">
          View delegated work
        </Link>
      </Page>
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { Page, PageHeader } from "~/design-system/components/page";
import { getSession } from "~/server/better-auth/server";
import { db } from "~/server/db";
import { recentDelegations } from "~/server/delegation/service";
export default async function Delegations() {
  const session = await getSession();
  if (!session) redirect("/");
  const rows = await recentDelegations(db, session.user.id);
  return (
    <main>
      <Page width="narrow">
        <PageHeader
          title="Delegated work"
          description="ZipBot stays your main assistant. Extra assistants can give a text-only second opinion when you ask."
        />
        <Link href="/assistants" className="underline">
          Manage extra assistants
        </Link>
        {rows.length === 0 ? (
          <p>
            No delegated work yet. Add an extra assistant, then ask ZipBot for
            their second opinion.
          </p>
        ) : (
          rows.map((row) => (
            <section
              key={row.id}
              className="space-y-2 rounded-xl border border-line p-4"
            >
              <h2 className="font-semibold">{row.specialistName}</h2>
              <p>Status: {row.state}</p>
              <p>{row.startedAt.toLocaleString()}</p>
              <details>
                <summary>Brief shared with specialist</summary>
                <p className="break-words whitespace-pre-wrap">{row.brief}</p>
              </details>
              {row.result && (
                <details>
                  <summary>Second opinion</summary>
                  <p className="break-words whitespace-pre-wrap">
                    {row.result}
                  </p>
                </details>
              )}
              {row.state === "failed" && (
                <p>
                  Could not confirm a result. Nothing will retry automatically.
                </p>
              )}
            </section>
          ))
        )}
      </Page>
    </main>
  );
}

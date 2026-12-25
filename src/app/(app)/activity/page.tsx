import { env } from "~/env";
import Link from "next/link";
import { RoutineToggle } from "./routine-toggle";
import { redirect } from "next/navigation";
import { Page, PageHeader } from "~/design-system/components/page";
import { Button } from "~/design-system/components/button";
import { getSession } from "~/server/better-auth/server";
import { db } from "~/server/db";
import { activityOverview } from "~/server/activity/overview";
import { supportsLocalRoutineScheduler } from "~/server/routines/local-scheduler-policy";
const date = (value: Date, timezone = "UTC") => {
  try {
    return (
      value.toLocaleString("en-US", {
        timeZone: timezone,
        dateStyle: "medium",
        timeStyle: "short",
      }) +
      " " +
      timezone
    );
  } catch {
    return value.toISOString();
  }
};
export default async function ActivityPage() {
  const session = await getSession();
  if (!session) redirect("/");
  const data = await activityOverview(db, session.user.id);
  return (
    <main>
      <Page width="narrow">
        <PageHeader
          title="Activity"
          description="See what ZipBot is doing, what needs your approval, and what's scheduled next."
        />
        <Link href="/usage" className="underline">
          Zip Usage
        </Link>
        <section className="space-y-3 rounded-xl border border-line p-4">
          <h2 className="font-semibold">Needs your attention</h2>
          {data.filePending + data.appPending + data.mailPending === 0 ? (
            <p>All caught up.</p>
          ) : (
            <p>
              {data.filePending + data.appPending + data.mailPending} request(s)
              waiting for your approval.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button render={<Link href="/computer" />}>
              Computer ({data.filePending})
            </Button>
            <Button render={<Link href="/app-actions" />}>
              Apps ({data.appPending})
            </Button>
            <Button render={<Link href="/mail-approvals" />}>
              Mail ({data.mailPending})
            </Button>
          </div>
        </section>
        <section className="space-y-3 rounded-xl border border-line p-4">
          <h2 className="font-semibold">Routines</h2>
          {env.ZIPBOT_LOCAL_WEB_ONLY === "1" && (
            <p className="text-sm text-ink-secondary">
              {supportsLocalRoutineScheduler(env)
                ? "Routines run while ZipBot is open. Reopen ZipBot to catch up on an overdue schedule."
                : "Automatic local routines require local storage. Open ZipBot with its private local stores to enable them."}
            </p>
          )}
          {data.routines.length === 0 ? (
            <p>
              Nothing scheduled yet. In chat, try “Every Monday at 9am, remind
              me to review the week.” Include your time zone.
            </p>
          ) : (
            data.routines.map((r) => (
              <div key={r.id} className="border-b border-line py-2">
                <p className="font-medium">{r.name}</p>
                <p>
                  {r.enabled
                    ? r.nextRunAt
                      ? `Next: ${date(r.nextRunAt, r.timezone)}`
                      : "Enabled; next time unavailable"
                    : "Paused"}
                </p>
                <p className="text-sm">
                  Delivery:{" "}
                  {r.outputFormat && r.outputChannels.length
                    ? r.outputChannels.join(", ")
                    : "ZipBot chat only"}
                </p>
                <Link href={`/bots/${r.botId}`} className="underline">
                  Open assistant to manage
                </Link>
                <RoutineToggle id={r.id} enabled={r.enabled} name={r.name} />
              </div>
            ))
          )}
          <Button
            render={
              <Link href={data.main ? `/bots/${data.main.id}` : "/bots/new"} />
            }
          >
            Ask ZipBot
          </Button>
        </section>
        {data.triggers.length > 0 && (
          <section className="space-y-2 rounded-xl border border-line p-4">
            <h2 className="font-semibold">Existing app triggers</h2>
            {data.triggers.map((t) => (
              <div key={t.id}>
                <p>
                  {t.name} · {t.enabled ? "Enabled" : "Paused"}
                </p>
                <p className="text-sm">
                  Delivery:{" "}
                  {t.outputFormat && t.outputChannels.length
                    ? t.outputChannels.join(", ")
                    : "ZipBot chat only"}
                </p>
                <Link href={`/bots/${t.botId}`} className="underline">
                  Open assistant
                </Link>
              </div>
            ))}
            <p className="text-sm">
              New external triggers are not available yet.
            </p>
          </section>
        )}
        <section className="space-y-3 rounded-xl border border-line p-4">
          <h2 className="font-semibold">Recent work</h2>
          {data.events.length === 0 ? (
            <p>
              No work yet. Computer jobs, app reads, delegated work and routine
              runs appear here.
            </p>
          ) : (
            data.events.map((r) => (
              <Link
                href={r.href}
                key={r.href + ":" + r.id}
                className="block border-b border-line py-2"
              >
                <p>
                  {r.title} · {r.state.replaceAll("_", " ")}
                </p>
                <p className="text-sm text-ink-secondary">{date(r.at)}</p>
              </Link>
            ))
          )}
        </section>
      </Page>
    </main>
  );
}

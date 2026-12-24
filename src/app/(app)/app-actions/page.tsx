"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
type EventTime = { date?: string; dateTime?: string; timeZone?: string };
type Action = {
  kind: "gmail_list_labels" | "calendar_list_events";
  windowStart: string | null;
  windowEnd: string | null;
  id: string;
  accountId: string;
  accountLabel: string;
  payloadHash: string;
  state: string;
  createdAt: string;
  expiresAt: string;
  result: null | {
    events?: {
      id: string;
      summary?: string;
      start: EventTime;
      end: EventTime;
    }[];
    labels?: { id: string; name: string; type: string }[];
    truncated: boolean;
  };
};
const call = async (data: Record<string, unknown>) => {
  const res = await fetch("/api/app-actions/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (res.status === 429) throw new Error("ZIP_USAGE_FULL");
  if (!res.ok) throw Error("Request rejected");
  return res.json() as Promise<unknown>;
};
export default function AppApprovals() {
  const [actions, setActions] = useState<Action[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const active = useRef(false);
  const refresh = useCallback(async () => {
    try {
      const next = (await call({ action: "list" })) as { actions: Action[] };
      setActions(next.actions);
      setError("");
    } catch {
      setError("Could not load app approvals.");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function decide(a: Action, approved: boolean) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    try {
      await call({
        action: "approve",
        id: a.id,
        expectedHash: a.payloadHash,
        approved,
      });
      await refresh();
    } catch (e) {
      setError(
        e instanceof Error && e.message === "ZIP_USAGE_FULL"
          ? "Zip Usage is full today. Wait for the daily reset."
          : "Request rejected. Refresh before trying again.",
      );
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">App approvals</h1>
      <p>
        ZipBot asks before accessing your connected apps. It can view Gmail
        labels or upcoming Google Calendar event titles and times. No messages
        are read or sent, and no calendar events are changed.
      </p>
      <div className="flex flex-wrap gap-4">
        <Link className="underline" href="/connections">
          Connect apps
        </Link>
        <button
          className="underline"
          onClick={() => void refresh()}
          disabled={busy}
        >
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {actions === null ? (
        <p>Loading…</p>
      ) : actions.length === 0 ? (
        <p>
          No requests yet. Connect Gmail or Google Calendar, then ask ZipBot to
          show your Gmail labels or the next seven days of calendar events.
        </p>
      ) : (
        actions.map((a) => (
          <section
            key={a.id}
            className="space-y-2 rounded-xl border border-line p-4"
          >
            <h2 className="font-semibold">
              {a.kind === "calendar_list_events"
                ? "View Google Calendar events (read only)"
                : "View Gmail labels (read only)"}
            </h2>
            {a.kind === "calendar_list_events" && (
              <p className="text-sm break-words">
                Primary calendar: {a.windowStart} to {a.windowEnd} (UTC). Up to
                20 events, titles and times only. No attendees, locations or
                descriptions.
              </p>
            )}
            <p className="break-all">
              Account: {a.accountLabel} ({a.accountId.slice(-8)})
            </p>
            <p>Status: {a.state.replaceAll("_", " ")}</p>
            <p className="text-sm">
              Requested {new Date(a.createdAt).toLocaleString()}
            </p>
            {a.state === "waiting_approval" && (
              <>
                <p>
                  Expires {new Date(a.expiresAt).toLocaleString()}. Approving{" "}
                  {a.kind === "calendar_list_events"
                    ? "reads only the specified calendar window."
                    : "reads only the names and types of labels."}
                </p>
                <div className="flex gap-3">
                  <button
                    disabled={busy}
                    onClick={() => void decide(a, true)}
                    className="rounded-lg bg-ink px-4 py-2 text-surface"
                  >
                    Approve once
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void decide(a, false)}
                    className="rounded-lg border px-4 py-2"
                  >
                    Reject
                  </button>
                </div>
              </>
            )}
            {a.state === "succeeded" && a.result && (
              <details>
                <summary>
                  {a.kind === "calendar_list_events"
                    ? "View events"
                    : "View labels"}
                </summary>
                <ul className="list-disc pl-5">
                  {a.result.labels?.map((x) => (
                    <li key={x.id} className="break-all">
                      {x.name} ({x.type})
                    </li>
                  ))}
                </ul>
                {a.result.events && (
                  <ul className="list-disc pl-5">
                    {a.result.events.map((event) => (
                      <li key={event.id} className="break-all">
                        {event.summary || "Untitled event"}:{" "}
                        {event.start.dateTime || event.start.date} to{" "}
                        {event.end.dateTime || event.end.date}
                      </li>
                    ))}
                  </ul>
                )}
                {a.result.events?.length === 0 && (
                  <p>No events found within this window.</p>
                )}
                {a.result.truncated && (
                  <p>
                    {a.kind === "calendar_list_events"
                      ? "More events exist; only the first page was read."
                      : "Showing the first 100 labels."}
                  </p>
                )}
              </details>
            )}
            {a.state === "failed" && (
              <p>
                Could not confirm the read. Nothing will retry automatically.
              </p>
            )}
          </section>
        ))
      )}
    </main>
  );
}

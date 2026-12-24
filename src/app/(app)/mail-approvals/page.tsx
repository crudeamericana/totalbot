"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
type Payload =
  | { op: "list" }
  | { op: "detail"; messageId: string; from: string; subject: string }
  | { op: "send"; draft: { to: string; subject: string; text: string } };
type MailResult = {
  messages?: {
    message_id: string;
    from: string;
    subject?: string;
    timestamp: string;
  }[];
  text?: string;
  truncated?: boolean;
  message_id?: string;
  thread_id?: string;
};
type Action = {
  id: string;
  email: string;
  payload: Payload;
  digest: string;
  state: string;
  expiresAt: string;
  result: MailResult | null;
};
async function call(action: Record<string, unknown>) {
  const r = await fetch("/api/mail-approvals/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
    cache: "no-store",
  });
  if (r.status===429) throw new Error("ZIP_USAGE_FULL");
  if (!r.ok) throw Error("Request rejected");
  return r.json() as Promise<unknown>;
}
export default function MailApprovals() {
  const [actions, setActions] = useState<Action[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const active = useRef(false);
  const refresh = useCallback(async () => {
    try {
      setActions(
        ((await call({ action: "list" })) as { actions: Action[] }).actions,
      );
      setError("");
    } catch {
      setError("Could not load mail approvals.");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function decide(a: Action, approve: boolean) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    try {
      await call({ action: "decide", id: a.id, digest: a.digest, approve });
      await refresh();
    } catch (e) {
      setError(e instanceof Error && e.message==="ZIP_USAGE_FULL" ? "Zip Usage is full today. Wait for the daily reset." : "Request not confirmed. Refresh and check the provider before trying again.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">Mail approvals</h1>
      <p>
        ZipBot prepares requests, but only you can approve a read or send.
        Sending is limited to one recipient on your approved list.
      </p>
      <div className="flex gap-4">
        <Link href="/agent-mail" className="underline">
          Inbox settings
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
          No requests yet. Ask ZipBot to check your dedicated inbox or prepare
          an email draft.
        </p>
      ) : (
        actions.map((a) => (
          <section
            key={a.id}
            className="space-y-3 rounded-xl border border-line p-4"
          >
            <h2 className="font-semibold">
              {a.payload.op === "send"
                ? "Send one email"
                : a.payload.op === "detail"
                  ? "Read one message"
                  : "Read recent mail"}
            </h2>
            <p className="break-all">Inbox: {a.email}</p>
            {a.payload.op === "detail" && (
              <>
                <p className="break-words">From: {a.payload.from}</p>
                <p className="break-words">Subject: {a.payload.subject}</p>
              </>
            )}
            {a.payload.op === "send" && (
              <>
                <p className="break-all">To: {a.payload.draft.to}</p>
                <p className="break-words">
                  Subject: {a.payload.draft.subject}
                </p>
                <p className="break-words whitespace-pre-wrap">
                  {a.payload.draft.text}
                </p>
                <p className="text-sm">
                  Your provider may add its configured signature/footer.
                </p>
              </>
            )}
            <p>Status: {a.state.replaceAll("_", " ")}</p>
            {a.state === "waiting_approval" && (
              <>
                <p>
                  Expires {new Date(a.expiresAt).toLocaleString()}.{" "}
                  {a.payload.op === "send"
                    ? "Approving sends exactly this draft; this cannot be undone."
                    : "Approving allows ZipBot to read these details."}
                </p>
                <div className="flex gap-3">
                  <button
                    disabled={busy}
                    onClick={() => void decide(a, true)}
                    className="rounded-lg bg-ink px-4 py-2 text-surface"
                  >
                    {a.payload.op === "send"
                      ? "Approve and send"
                      : "Approve read"}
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
            {a.state === "unconfirmed" && (
              <p>
                Outcome not confirmed. Check your AgentMail inbox/sent folder.
                ZipBot will not retry.
              </p>
            )}
            {a.state === "succeeded" && a.result != null && (
              <details>
                <summary>
                  {a.payload.op === "send"
                    ? "Provider receipt"
                    : "View approved result"}
                </summary>
                {a.result.messages?.map((m) => (
                  <div key={m.message_id} className="border-t border-line py-2">
                    <p className="font-medium break-words">
                      {m.subject ?? "(No subject)"}
                    </p>
                    <p className="break-words">
                      {m.from} · {new Date(m.timestamp).toLocaleString()}
                    </p>
                  </div>
                ))}
                {a.result.text !== undefined && (
                  <p className="break-words whitespace-pre-wrap">
                    {a.result.text || "(No plain-text message)"}
                  </p>
                )}
                {a.result.truncated && (
                  <p>Showing only the first 12,000 characters.</p>
                )}
                {a.payload.op === "send" && (
                  <p className="break-all">
                    Provider message ID: {a.result.message_id}
                  </p>
                )}
              </details>
            )}
          </section>
        ))
      )}
    </main>
  );
}

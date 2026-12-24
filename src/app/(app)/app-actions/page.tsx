"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
type Action = {
  id: string;
  accountId: string;
  accountLabel: string;
  payloadHash: string;
  state: string;
  createdAt: string;
  expiresAt: string;
  result: null | {
    labels: { id: string; name: string; type: string }[];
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
  if (res.status===429) throw new Error("ZIP_USAGE_FULL");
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
      setError(e instanceof Error && e.message==="ZIP_USAGE_FULL" ? "Zip Usage is full today. Wait for the daily reset." : "Request rejected. Refresh before trying again.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">App approvals</h1>
      <p>
        ZipBot asks before accessing your connected apps. Only viewing Gmail
        label names is available right now. No messages are read or sent.
      </p>
      <div className="flex flex-wrap gap-4">
        <Link className="underline" href="/connections">
          Connect Gmail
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
          No requests yet. Once Gmail is connected, ask ZipBot to show your
          Gmail labels.
        </p>
      ) : (
        actions.map((a) => (
          <section
            key={a.id}
            className="space-y-2 rounded-xl border border-line p-4"
          >
            <h2 className="font-semibold">View Gmail labels (read only)</h2>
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
                  Expires {new Date(a.expiresAt).toLocaleString()}. Approving
                  reads only the names and types of labels.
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
                <summary>View labels</summary>
                <ul className="list-disc pl-5">
                  {a.result.labels.map((x) => (
                    <li key={x.id} className="break-all">
                      {x.name} ({x.type})
                    </li>
                  ))}
                </ul>
                {a.result.truncated && <p>Showing the first 100 labels.</p>}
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

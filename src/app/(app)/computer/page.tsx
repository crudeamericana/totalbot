"use client";
import { useCallback, useEffect, useRef, useState } from "react";
type Job = {
  id: string;
  state: string;
  payload: unknown;
  payloadHash: string;
  createdAt: string;
  result: unknown;
};
type Snapshot = {
  computer: null | {
    disabled: boolean;
    heartbeat: string | null;
    deviceExpires: string | null;
  };
  jobs: Job[];
  wakeAvailable?: boolean;
};
async function invoke(action: Record<string, unknown>) {
  const r = await fetch("/api/computer/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
    cache: "no-store",
  });
  if (!r.ok) throw Error("Computer request rejected");
  return r.json() as Promise<unknown>;
}
export default function ComputerPage() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [enrollment, setEnrollment] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const refresh = useCallback(async () => {
    try {
      const next = (await invoke({ action: "list" })) as Snapshot;
      setSnapshot(next);
      if (next.computer?.deviceExpires || next.computer?.disabled)
        setEnrollment(null);
      setError("");
    } catch {
      setError("Could not load computer status");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function act(action: Record<string, unknown>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    try {
      const result = (await invoke(action)) as { enrollment?: string };
      if (result.enrollment) setEnrollment(result.enrollment);
      if (action.action === "disable") setEnrollment(null);
      await refresh();
    } catch {
      setError("Computer request rejected. Refresh before trying again.");
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-5">
      <header>
        <h1 className="text-2xl font-semibold">Computer</h1>
        <p>Owner-only connection and approval inbox.</p>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="space-y-2 rounded-lg border p-4">
        <h2 className="font-semibold">Machine status</h2>
        <p>
          {!snapshot
            ? "Loading…"
            : !snapshot.computer
              ? "Not enrolled"
              : snapshot.computer.disabled
                ? "Disabled"
                : snapshot.computer.deviceExpires
                  ? new Date(snapshot.computer.deviceExpires) > new Date()
                    ? "Device registered"
                    : "Device expired; re-enroll"
                  : "Waiting for enrollment"}
        </p>
        {snapshot?.computer?.heartbeat && (
          <p>
            Last heartbeat:{" "}
            {new Date(snapshot.computer.heartbeat).toLocaleString()}
          </p>
        )}
        {snapshot && !snapshot.computer && (
          <button
            disabled={busy}
            onClick={() => void act({ action: "provision" })}
          >
            Create enrollment code
          </button>
        )}
        {snapshot?.computer && !snapshot.computer.disabled && (
          <button
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "Disable this computer and cancel outstanding work?",
                )
              )
                void act({ action: "disable" });
            }}
          >
            Disable computer and cancel queued work
          </button>
        )}
        {snapshot?.computer && (
          <button
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "Issue a fresh enrollment code and revoke the previous device? Finish or cancel outstanding jobs first.",
                )
              )
                void act({ action: "reenroll" });
            }}
          >
            Re-enroll / replace device
          </button>
        )}
        <p>
          For an InstaBox Linux machine, use the{" "}
          <a
            className="underline"
            href="https://github.com/crudeamericana/totalbot/blob/main/INSTABOX.md"
            target="_blank"
            rel="noreferrer"
          >
            one-command setup guide
          </a>
          .
        </p>
        {enrollment && (
          <div>
            <p>
              One-time enrollment code (expires in 10 minutes). Do not share it
              or put it in chat.
            </p>
            <code className="break-all">{enrollment}</code>
            <button onClick={() => setEnrollment(null)}>Hide code</button>
          </div>
        )}
        {snapshot?.wakeAvailable &&
          snapshot.jobs.some((j) => j.state === "queued") && (
            <button
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Wake the configured machine for a bounded work window? This may consume your provider compute allowance.",
                  )
                )
                  void act({ action: "wake" });
              }}
            >
              Wake & process approved work
            </button>
          )}
        <button
          disabled={busy}
          onClick={() => {
            if (!active.current) void refresh();
          }}
        >
          Refresh status
        </button>
      </div>
      <h2 className="text-lg font-semibold">Jobs and approvals</h2>
      {snapshot?.jobs.map((job) => (
        <section key={job.id} className="space-y-3 rounded-lg border p-4">
          <p className="font-semibold">{job.state.replaceAll("_", " ")}</p>
          <pre className="overflow-auto text-sm break-all whitespace-pre-wrap">
            {JSON.stringify(job.payload, null, 2)}
          </pre>
          <p className="text-xs break-all">
            Exact payload hash: {job.payloadHash}
          </p>
          {job.result !== null && (
            <pre className="overflow-auto text-sm break-all whitespace-pre-wrap">
              {JSON.stringify(job.result, null, 2)}
            </pre>
          )}
          {job.state === "waiting_approval" && (
            <div className="flex gap-4">
              <button
                disabled={busy}
                onClick={() =>
                  void act({
                    action: "approve",
                    id: job.id,
                    expectedHash: job.payloadHash,
                    approved: true,
                  })
                }
              >
                Approve exact file operation
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  void act({
                    action: "approve",
                    id: job.id,
                    expectedHash: job.payloadHash,
                    approved: false,
                  })
                }
              >
                Reject
              </button>
            </div>
          )}
          {["queued", "leased", "running"].includes(job.state) && (
            <button
              disabled={busy}
              onClick={() => void act({ action: "cancel", id: job.id })}
            >
              Cancel
            </button>
          )}
        </section>
      ))}
      {snapshot?.jobs.length === 0 && <p>No computer jobs yet.</p>}
    </main>
  );
}

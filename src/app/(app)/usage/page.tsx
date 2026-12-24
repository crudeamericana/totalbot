"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
type Usage = { dailyLimit: number; admitted: number; resetAt: string };
async function call(data: Record<string, unknown>) {
  const r = await fetch("/api/usage/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (!r.ok) throw Error("Usage request failed");
  return r.json() as Promise<Usage>;
}
export default function UsagePage() {
  const [usage, setUsage] = useState<Usage | null>(null),
    [dailyLimit, setLimit] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const u = await call({ action: "status" });
      setUsage(u);
      setLimit(String(u.dailyLimit));
      setError("");
    } catch {
      setError("Couldn't load usage.");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const u = await call({
        action: "setLimit",
        dailyLimit: Number(dailyLimit),
      });
      setUsage(u);
      setLimit(String(u.dailyLimit));
      setError("");
    } catch {
      setError("Couldn't save your limit.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">Usage limits</h1>
      <p>
        Limit the number of model calls ZipBot may start each day, including
        scheduled work and specialist second opinions.
      </p>
      {error && <p role="alert">{error}</p>}
      {usage ? (
        <section className="space-y-4 rounded-xl border border-line p-4">
          <h2 className="font-semibold">
            {usage.admitted} of {usage.dailyLimit} calls reserved today
          </h2>
          <progress
            max={usage.dailyLimit}
            value={Math.min(usage.admitted, usage.dailyLimit)}
            className="w-full"
          />
          <p>
            {Math.max(0, usage.dailyLimit - usage.admitted)} remaining. Resets{" "}
            {new Date(usage.resetAt).toLocaleString()} (midnight UTC).
          </p>
          <form className="space-y-2" onSubmit={save}>
            <label className="block">
              Daily model-call limit (1–1,000)
              <input
                className="mt-1 block w-full rounded-md border border-line p-2"
                type="number"
                min={1}
                max={1000}
                step={1}
                required
                value={dailyLimit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </label>
            <button
              disabled={busy}
              className="rounded-lg bg-ink px-4 py-2 text-surface"
            >
              {busy ? "Saving…" : "Save limit"}
            </button>
          </form>
          <button
            className="underline"
            onClick={() => void refresh()}
            disabled={busy}
          >
            Refresh usage
          </button>
          <p className="text-sm">
            This counts admitted model requests, including failed or stopped
            work, not tokens, completed tasks, or dollars. A task can make
            several model calls. Your provider's charges and quotas are
            separate; this is not a dollar spending cap.
          </p>
        </section>
      ) : (
        <p>Loading…</p>
      )}
    </main>
  );
}

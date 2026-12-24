"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
type Usage = {
  dailyLimit: number;
  admitted: number;
  resetAt: string;
  mode: "default" | "byok" | "local";
  aiPaused?: boolean;
  providerLimits?: {
    provider: string;
    admitted: number;
    limit: number;
    blocked: boolean;
  }[];
};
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
      <h1 className="text-2xl font-semibold">Zip Usage</h1>
      {error && <p role="alert">{error}</p>}
      {usage ? (
        <section className="space-y-4 rounded-xl border border-line p-4">
          <p className="text-sm text-ink-tertiary">
            {usage.mode === "default"
              ? "Default allowance"
              : usage.mode === "local"
                ? "Your local setup · safety allowance"
                : "Your API key · safety allowance"}
          </p>
          <h2 className="text-3xl font-semibold">
            {Math.min(
              100,
              Math.round((usage.admitted * 100) / usage.dailyLimit),
            )}
            % used
          </h2>
          <progress
            aria-label="Zip Usage"
            max={usage.dailyLimit}
            value={Math.min(usage.admitted, usage.dailyLimit)}
            className="w-full"
          />
          <p>
            Resets{" "}
            {new Date(usage.resetAt).toLocaleString(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
            .
          </p>
          {usage.aiPaused && (
            <p role="status">
              Connected free AI providers are paused. Wait for their limits to
              reset or review Your AI.
            </p>
          )}
          {usage.admitted >= usage.dailyLimit ? (
            <p role="status">
              You've reached today's allowance. New work pauses until the reset.
              You can still read, cancel, or manage existing work.
            </p>
          ) : usage.admitted / usage.dailyLimit >= 0.8 ? (
            <p>You're getting close to today's allowance.</p>
          ) : (
            !usage.aiPaused && <p>You're good to go.</p>
          )}
          <details className="space-y-3 rounded-lg border border-line p-3">
            <summary className="cursor-pointer">About your usage</summary>
            {usage.providerLimits?.map((p) => (
              <p key={p.provider}>
                {p.provider === "openrouter" ? "OpenRouter" : "Groq"}:{" "}
                {p.admitted}/{p.limit} reserved requests
                {p.blocked ? " · provider paused" : ""}. Provider's own balance
                may differ.
              </p>
            ))}
            <p>
              {usage.admitted} of {usage.dailyLimit} work steps reserved. A task
              may use multiple steps. Model calls, approved email/app actions,
              computer jobs and wakes share this allowance. Cancelled approvals
              do not use it.
            </p>
            <p>
              This is a ZipBot safety allowance, not your provider's credit
              balance or dollar spending limit. Provider plan quotas and actual
              charges remain separate; ZipBot never upgrades your plan.
            </p>
            {usage.mode !== "default" && (
              <form className="space-y-2" onSubmit={save}>
                <label className="block">
                  Daily safety allowance (1–1,000)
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
            )}
          </details>
          <button
            className="underline"
            onClick={() => void refresh()}
            disabled={busy}
          >
            Refresh usage
          </button>
        </section>
      ) : (
        <p>Loading…</p>
      )}
    </main>
  );
}

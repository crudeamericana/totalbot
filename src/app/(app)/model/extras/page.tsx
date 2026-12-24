"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
type Status = {
  mode: string;
  openrouterConnected: boolean;
  groqConnected: boolean;
  connected: boolean;
};
async function api(data: Record<string, unknown>) {
  const r = await fetch("/api/model-access/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (!r.ok) throw Error("Connection unavailable");
  return r.json();
}
export default function Extras() {
  const [status, setStatus] = useState<Status | null>(null),
    [key, setKey] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [eligible, setEligible] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    api({ action: "status" })
      .then(setStatus)
      .catch(() => setError("Couldn't check AI connections."));
  }, []);
  async function connect(e: FormEvent) {
    e.preventDefault();
    if (busy || !confirmed || !eligible || !key.trim()) return;
    setBusy(true);
    setError("");
    try {
      setStatus(
        await api({
          action: "groq",
          key: key.trim(),
          confirmed: true,
          eligibleDeveloper: true,
        }),
      );
      setKey("");
      setConfirmed(false);
      setEligible(false);
    } catch {
      setError("Couldn't verify the Groq key. Check it and your free plan.");
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    if (busy) return;
    setBusy(true);
    try {
      setStatus(await api({ action: "disconnectGroq" }));
    } catch {
      setError("Couldn't disconnect.");
    } finally {
      setBusy(false);
    }
  }
  if (status?.mode === "local")
    return (
      <main className="mx-auto max-w-xl space-y-4 p-5">
        <h1 className="text-2xl font-semibold">Local AI is active</h1>
        <p>
          Your prompts stay with the selected model on this computer. Cloud
          providers are not used in this mode.
        </p>
        <Link href="/model/local" className="underline">
          Local model setup
        </Link>
      </main>
    );
  return (
    <main className="mx-auto max-w-xl space-y-4 p-5">
      <h1 className="text-2xl font-semibold">Want more free fuel?</h1>
      <p>
        More eligible, connected providers can give ZipBot more room to work.
        This is optional. Each provider has its own limits and account.
      </p>
      {status?.mode === "free" && status.connected ? (
        <p>You're ready to start chatting.</p>
      ) : (
        <p>
          <Link className="underline" href="/model">
            Connect your first AI provider
          </Link>{" "}
          first.
        </p>
      )}
      <section className="space-y-3 rounded-xl border border-line p-4">
        <h2 className="font-semibold">
          OpenRouter {status?.openrouterConnected ? "· Connected" : ""}
        </h2>
        <p>
          Free model router. No card required for its free plan. ZipBot uses at
          most 50 reserved model requests per UTC day.
        </p>
      </section>
      <section className="space-y-3 rounded-xl border border-line p-4">
        <h2 className="font-semibold">
          Groq {status?.groqConnected ? "· Key verified" : ""}
        </h2>
        <p>
          Optional for eligible developers and businesses only (not direct
          consumer use). ZipBot caps this provider at 100 reserved requests per
          day. Actual limits may be lower. No paid fallback.
        </p>
        {status?.groqConnected ? (
          <button disabled={busy} className="underline" onClick={disconnect}>
            Disconnect Groq
          </button>
        ) : (
          <details className="space-y-3">
            <summary className="cursor-pointer underline">
              Developer / business connection
            </summary>
            <form className="space-y-3" onSubmit={connect}>
              <label className="block text-sm">
                <input
                  type="checkbox"
                  checked={eligible}
                  onChange={(e) => setEligible(e.target.checked)}
                />{" "}
                I use Groq for eligible developer or business purposes under the{" "}
                <a
                  href="https://console.groq.com/docs/legal/services-agreement"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Groq Services Agreement
                </a>
                , not direct consumer use.
              </label>
              {eligible && (
                <>
                  <a
                    className="block underline"
                    href="https://console.groq.com/keys"
                    target="_blank"
                    rel="noreferrer"
                  >
                    1. Sign up / sign in to Groq and create your free API key ↗
                  </a>
                  <label className="block">
                    2. Paste your API key
                    <input
                      className="mt-1 block w-full rounded border border-line p-2"
                      type="password"
                      autoComplete="off"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      required
                      maxLength={256}
                    />
                  </label>
                  <label className="block text-sm">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />{" "}
                    I confirm this is my no-billing Groq Free plan and authorize
                    ZipBot to send my requests to Groq. ZipBot can verify the
                    key, but not the billing tier. I will disconnect if I
                    upgrade; otherwise provider charges could apply.
                  </label>
                  <p className="text-sm">
                    Confirmation expires in 30 days. Review{" "}
                    <a
                      href="https://console.groq.com/docs/your-data"
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      Groq data controls
                    </a>{" "}
                    and enable zero-data-retention if appropriate.
                  </p>
                  <button
                    disabled={
                      busy ||
                      !confirmed ||
                      !eligible ||
                      !key ||
                      !status?.openrouterConnected
                    }
                    className="rounded bg-ink px-4 py-2 text-surface"
                  >
                    {busy ? "Verifying…" : "Connect Groq"}
                  </button>
                </>
              )}
            </form>
          </details>
        )}
      </section>
      <details className="text-sm text-ink-secondary">
        <summary className="cursor-pointer">
          Other providers being evaluated
        </summary>
        <p>
          Cloudflare: free-plan billing could not be verified safely.
          Pollinations: no eligible official free tool-capable model. No signups
          needed.
        </p>
      </details>
      {error && <p role="alert">{error}</p>}
      <Link
        href="/"
        className="block rounded-lg bg-ink px-4 py-3 text-center text-surface"
      >
        Do it later · Start chatting
      </Link>
    </main>
  );
}

"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
type ModelStatus = {
  mode: "free" | "gateway" | "byok" | "local";
  localModel?: string | null;
  connected: boolean;
  openrouterConnected: boolean;
  groqConnected: boolean;
  gatewayAvailable: boolean;
  local: boolean;
};
export default function ModelAccess() {
  const [status, setStatus] = useState<ModelStatus | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function action(action: string) {
    const r = await fetch("/api/model-access/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
      cache: "no-store",
    });
    if (!r.ok) throw Error("Model access unavailable");
    return r.json();
  }
  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get("connection") === "retry"
    )
      setError("Connection wasn't completed. Try again.");
    action("status")
      .then(setStatus)
      .catch(() => setError("Couldn't load AI setup."));
  }, []);
  async function connect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await action("connect"),
        u = new URL(result.url);
      if (u.origin !== "https://openrouter.ai" || u.pathname !== "/auth")
        throw Error("Invalid redirect");
      window.location.assign(u.href);
    } catch {
      setError("Couldn't start the connection. Try again.");
      setBusy(false);
    }
  }
  async function change(actionName: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setStatus(await action(actionName));
    } catch {
      setError("Couldn't change AI connection.");
    } finally {
      setBusy(false);
    }
  }
  const card = "space-y-2 rounded-xl border border-line p-4",
    primary = "block rounded-lg bg-ink px-4 py-2 text-center text-surface";
  if (status?.mode === "local")
    return (
      <main className="mx-auto max-w-xl space-y-4 p-5">
        <h1 className="text-2xl font-semibold">Your local AI</h1>
        <p>
          {status.localModel ?? "Reviewed local model"} ·{" "}
          {status.connected ? "Ready on this computer" : "Not running"}
        </p>
        <p>
          No model account, card, or cloud inference. Restart the local
          installer to change models.
        </p>
        <Link
          href={status.connected ? "/" : "/model/local"}
          className={primary}
        >
          {status.connected ? "Start chatting" : "Local setup"}
        </Link>
        <Link href="/model/local" className="block underline">
          Browse local models
        </Link>
      </main>
    );
  return (
    <main className="mx-auto max-w-xl space-y-4 p-5">
      <h1 className="text-2xl font-semibold">How do you want to start?</h1>
      <p>Pick one. You can change it later.</p>
      {status?.mode === "gateway" && (
        <div className={card}>
          <p>Your existing AI Gateway is active.</p>
          <Link href="/" className={primary}>
            Keep using it
          </Link>
        </div>
      )}
      {status?.mode === "byok" && status.connected && (
        <div className={card}>
          <p>Your own Gateway key is saved.</p>
          <Link href="/" className={primary}>
            Start chatting
          </Link>
          <button
            className="underline"
            onClick={() => void change("disconnectByok")}
            disabled={busy}
          >
            Disconnect my key
          </button>
        </div>
      )}
      <section className={card}>
        <h2 className="font-semibold">
          Quick Start{" "}
          <span className="text-sm text-ink-secondary">· Recommended</span>
        </h2>
        <p>
          Start with free AI. No payment card for the OpenRouter free plan. One
          sign-in, then you're ready. Add more eligible providers later if you
          want.
        </p>
        {status?.mode === "free" && status.connected ? (
          <>
            <Link className={primary} href="/model/extras">
              Manage free AI
            </Link>
            {!status.openrouterConnected && (
              <button disabled={busy} className="underline" onClick={connect}>
                Reconnect OpenRouter
              </button>
            )}
            <Link className="block underline" href="/">
              Start chatting
            </Link>
            {status.openrouterConnected && (
              <button
                className="underline"
                disabled={busy}
                onClick={() => void change("disconnect")}
              >
                Disconnect OpenRouter
              </button>
            )}
          </>
        ) : (
          <button
            disabled={busy || !status}
            className={primary}
            onClick={connect}
          >
            {busy ? "Connecting…" : "Quick Start · Connect free AI"}
          </button>
        )}
        <p className="text-sm">
          OpenRouter creates a key for your account that you can revoke there.
          ZipBot requests only zero-price models in this mode and never falls
          back to paid models.
        </p>
      </section>
      <section className={card}>
        <h2 className="font-semibold">BYOK</h2>
        <p>
          Use your own existing model API key. Your provider allowance and
          billing are separate.
        </p>
        <Link className="block underline" href="/model/byok">
          Use my own key
        </Link>
      </section>
      <section className={card}>
        <h2 className="font-semibold">Local</h2>
        <p>
          Run a downloaded model and ZipBot on your own computer. No model
          account or card.
        </p>
        <Link className="block underline" href="/model/local">
          Browse local models
        </Link>
      </section>
      {status?.mode !== "gateway" && status?.gatewayAvailable && (
        <button
          className="underline"
          disabled={busy}
          onClick={() => void change("gateway")}
        >
          Switch to my previously configured Gateway (provider charges may
          apply)
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}

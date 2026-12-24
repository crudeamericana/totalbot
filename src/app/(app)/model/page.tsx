"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
type Status = {
  mode: "free" | "gateway";
  connected: boolean;
  gatewayAvailable: boolean;
};
async function action(action: string) {
  const res = await fetch("/api/model-access/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
    cache: "no-store",
  });
  if (!res.ok) throw Error("Model access is unavailable");
  return res.json();
}
export default function ModelAccess() {
  const [status, setStatus] = useState<Status | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get("connection") === "retry"
    )
      setError("Connection not completed. Try again.");
    action("status")
      .then(setStatus)
      .catch(() => setError("Couldn't load model access."));
  }, []);
  async function connect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await action("connect");
      const u = new URL(result.url);
      if (u.origin !== "https://openrouter.ai" || u.pathname !== "/auth")
        throw Error("Invalid connection");
      window.location.assign(u.href);
    } catch {
      setError("Couldn't start the connection. Try again.");
      setBusy(false);
    }
  }
  async function gateway() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setStatus(await action("gateway"));
    } catch {
      setError("Gateway is not configured.");
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setStatus(await action("disconnect"));
    } catch {
      setError("Couldn't disconnect. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">Your AI</h1>
      <section className="space-y-3 rounded-xl border border-line p-4">
        <h2 className="font-semibold">
          {status?.mode === "gateway"
            ? "Your existing AI Gateway is active"
            : status?.connected
              ? "Free AI is connected"
              : "Connect free AI"}
        </h2>
        <p>
          One sign-in. No card needed for the free AI plan. ZipBot uses only
          free models with this connection and pauses if they're unavailable.
        </p>
        <p className="text-sm text-ink-secondary">
          OpenRouter and its model providers process your requests. ZipBot
          excludes providers that report collecting data and won't fall back to
          paid models. Availability and shared free quotas vary.
        </p>
        {status && !status.connected && (
          <button
            disabled={busy}
            onClick={connect}
            className="rounded-lg bg-ink px-4 py-2 text-surface"
          >
            {busy ? "Connecting…" : "Connect free AI"}
          </button>
        )}
        {status?.connected && (
          <>
            <Link
              className="block rounded-lg bg-ink px-4 py-2 text-center text-surface"
              href="/"
            >
              Continue to ZipBot
            </Link>
            <button disabled={busy} onClick={disconnect} className="underline">
              Disconnect from ZipBot
            </button>
            <p className="text-sm">
              To revoke the provider key completely, use{" "}
              <a
                className="underline"
                href="https://openrouter.ai/settings/keys"
                target="_blank"
                rel="noreferrer"
              >
                your OpenRouter key settings
              </a>
              .
            </p>
          </>
        )}
        {status?.mode === "free" && status.gatewayAvailable && (
          <button className="block underline" disabled={busy} onClick={gateway}>
            Switch to my existing AI Gateway (provider charges may apply)
          </button>
        )}
        {status?.mode === "gateway" && (
          <Link className="block underline" href="/">
            Keep using existing AI
          </Link>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}

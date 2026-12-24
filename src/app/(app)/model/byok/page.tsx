"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
export default function BYOK() {
  const [key, setKey] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !confirmed || !key.trim()) return;
    setBusy(true);
    try {
      const r = await fetch("/api/model-access/owner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "byok",
          key: key.trim(),
          confirmed: true,
        }),
        cache: "no-store",
      });
      if (!r.ok) throw Error("Save failed");
      setKey("");
      router.push("/");
    } catch {
      setError("Couldn't save your key. Try again.");
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-xl space-y-4 p-5">
      <Link href="/model" className="underline">
        Back
      </Link>
      <h1 className="text-2xl font-semibold">Use your own key</h1>
      <p>
        Bring your Vercel AI Gateway API key. ZipBot stores it encrypted and
        uses the configured GPT-5 mini model through that key. Your provider
        limits and charges apply independently.
      </p>
      <a
        href="https://vercel.com/ai-gateway"
        target="_blank"
        rel="noreferrer"
        className="underline"
      >
        Get an AI Gateway key ↗
      </a>
      <form
        className="space-y-3 rounded-xl border border-line p-4"
        onSubmit={save}
      >
        <label className="block">
          Your Gateway API key
          <input
            type="password"
            autoComplete="off"
            maxLength={256}
            required
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="mt-1 block w-full rounded border border-line p-2"
          />
        </label>
        <label className="block text-sm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />{" "}
          I understand my provider may charge me. Use this key for ZipBot
          instead of free routing. This disconnects saved free-provider keys
          from ZipBot; I can revoke them with their providers.
        </label>
        <button
          disabled={busy || !confirmed || !key.trim()}
          className="rounded bg-ink px-4 py-2 text-surface"
        >
          {busy ? "Saving…" : "Save key and start"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}

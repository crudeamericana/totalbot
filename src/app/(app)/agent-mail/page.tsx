"use client";
import Link from "next/link";
import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type FormEvent,
} from "react";
type Connection = {
  email: string;
  connectedAt: string;
  lastReadAt: string | null;
  sendingEnabled: boolean;
  allowedRecipients: string[];
};
type Message = { id: string; from: string; subject: string; timestamp: string };
async function call(action: Record<string, unknown>) {
  const r = await fetch("/api/agent-mail/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(action),
    cache: "no-store",
  });
  if (!r.ok) throw Error("Inbox request rejected");
  return r.json() as Promise<unknown>;
}
export default function AgentMailPage() {
  const [connection, setConnection] = useState<Connection | null | undefined>(
      undefined,
    ),
    [messages, setMessages] = useState<Message[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const active = useRef(false),
    keyField = useRef<HTMLInputElement>(null),
    sendKeyField = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try {
      setConnection(
        (
          (await call({ action: "status" })) as {
            connection: Connection | null;
          }
        ).connection,
      );
      setError("");
    } catch {
      setError("Could not load your inbox setup.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function act(data: Record<string, unknown>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const r = (await call(data)) as {
        connection?: Connection | null;
        messages?: Message[];
      };
      if (r.connection !== undefined) {
        setConnection(r.connection);
        setMessages(null);
      }
      if (r.messages) setMessages(r.messages);
    } catch {
      setError(
        "Could not complete this request. Check your scoped key and inbox address, or wait a few seconds before refreshing.",
      );
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const key = keyField.current?.value ?? "";
    if (keyField.current) keyField.current.value = "";
    void act({
      action: "connect",
      inbox: String(form.get("inbox") ?? "").trim(),
      key,
    });
  }
  function enableSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const key = sendKeyField.current?.value ?? "";
    if (sendKeyField.current) sendKeyField.current.value = "";
    void act({
      action: "enableSend",
      key,
      recipients: String(form.get("recipients") ?? "")
        .split(/[\s,]+/)
        .filter(Boolean),
    });
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">Agent email</h1>
      <p>
        Give ZipBot its own email address if you want one. Skip this if you only
        want chat.
      </p>
      {error && <p role="alert">{error}</p>}
      {connection === undefined ? (
        <p>Loading…</p>
      ) : connection === null ? (
        <section className="space-y-4 rounded-xl border border-line p-4">
          <h2 className="font-semibold">1. Get an email address</h2>
          <p>
            Open AgentMail, sign up or sign in, and create a dedicated inbox.
            Its free plan has limits; no paid plan is required for this setup.
          </p>
          <a
            className="inline-block rounded-lg bg-ink px-4 py-2 text-surface"
            href="https://console.agentmail.to/"
            target="_blank"
            rel="noreferrer"
          >
            Open AgentMail ↗
          </a>
          <h2 className="font-semibold">2. Create a key for that inbox</h2>
          <p>
            Use an inbox-scoped key with only inbox and message read
            permissions.{" "}
            <a
              className="underline"
              href="https://www.agentmail.to/docs/knowledge-base/getting-api-key"
              target="_blank"
              rel="noreferrer"
            >
              Official key guide ↗
            </a>
            . Do not use an organization-wide key.
          </p>
          <h2 className="font-semibold">3. Connect here</h2>
          <form onSubmit={connect} className="space-y-3">
            <label className="block">
              Agent email address
              <input
                className="mt-1 block w-full rounded-md border border-line p-2"
                type="email"
                name="inbox"
                required
                maxLength={254}
              />
            </label>
            <label className="block">
              Private inbox API key
              <input
                className="mt-1 block w-full rounded-md border border-line p-2"
                type="password"
                ref={keyField}
                autoComplete="off"
                required
                maxLength={512}
              />
            </label>
            <p className="text-sm">
              The key is encrypted when saved. Never paste it into chat. ZipBot
              can request reads only with your approval; sending requires a
              separate scoped key and approved addresses.
            </p>
            <button
              className="rounded-lg bg-ink px-4 py-2 text-surface"
              disabled={busy}
            >
              {busy ? "Checking…" : "Connect inbox"}
            </button>
          </form>
        </section>
      ) : (
        <section className="space-y-3 rounded-xl border border-line p-4">
          <h2 className="font-semibold">Connected inbox</h2>
          <Link href="/mail-approvals" className="underline">
            Mail approvals
          </Link>
          <p className="break-all">{connection.email}</p>
          <p>
            Click below to view up to 20 recent sender names and subjects. Ask
            ZipBot to request approved reads or prepare an outgoing draft.
            Nothing sends automatically.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              disabled={busy}
              onClick={() => void act({ action: "read" })}
              className="rounded-lg bg-ink px-4 py-2 text-surface"
            >
              {busy ? "Working…" : "Show recent mail"}
            </button>
            <button
              disabled={busy}
              onClick={() => void act({ action: "disconnect" })}
              className="rounded-lg border px-4 py-2"
            >
              Disconnect from ZipBot
            </button>
          </div>
          <p className="text-sm">
            Disconnecting removes the saved key from ZipBot, not the provider
            inbox. Revoke the key in AgentMail if you no longer need it.
          </p>
          <div className="space-y-3 border-t border-line pt-4">
            <h2 className="font-semibold">
              Optional: let ZipBot prepare outgoing mail
            </h2>
            {connection.sendingEnabled ? (
              <>
                <p>
                  Sending configured (not yet verified by a live send). Only
                  these addresses are approved:{" "}
                  {connection.allowedRecipients.join(", ")}
                </p>
                <button
                  className="rounded-lg border px-4 py-2"
                  disabled={busy}
                  onClick={() => void act({ action: "disableSend" })}
                >
                  Disable sending
                </button>
              </>
            ) : (
              <p>Sending is off.</p>
            )}
            <form onSubmit={enableSend} className="space-y-3">
              <p>
                Create another inbox-scoped AgentMail key with inbox read and
                message send permissions only. Enter addresses you explicitly
                allow. You will still review and approve every exact message.
              </p>
              <label className="block">
                Private sending key
                <input
                  className="mt-1 block w-full rounded-md border border-line p-2"
                  type="password"
                  ref={sendKeyField}
                  required
                  autoComplete="off"
                  maxLength={512}
                />
              </label>
              <label className="block">
                Approved recipient addresses (maximum 10)
                <textarea
                  className="mt-1 block w-full rounded-md border border-line p-2"
                  name="recipients"
                  required
                  maxLength={2550}
                  placeholder="name@example.com"
                />
              </label>
              <button
                className="rounded-lg bg-ink px-4 py-2 text-surface"
                disabled={busy}
              >
                {connection.sendingEnabled
                  ? "Replace sending settings"
                  : "Enable approved sending"}
              </button>
            </form>
          </div>
          {messages && messages.length === 0 ? (
            <p>No recent messages.</p>
          ) : (
            messages?.map((m) => (
              <div className="border-t border-line py-3" key={m.id}>
                <p className="font-medium break-words">{m.subject}</p>
                <p className="break-words">
                  {m.from} · {new Date(m.timestamp).toLocaleString()}
                </p>
              </div>
            ))
          )}
        </section>
      )}
    </main>
  );
}

import "server-only";
import { address, apiKey, identity, messageList } from "./contract";
const base = "https://api.agentmail.to/v0/inboxes/";
export type MailProvider = {
  verify: (
    inbox: string,
    key: string,
  ) => Promise<{ inbox_id: string; email: string }>;
  read: (inbox: string, key: string) => Promise<unknown>;
};
async function get(
  fetcher: typeof fetch,
  inbox: string,
  key: string,
  suffix: "" | "/messages?limit=20",
) {
  const url = base + encodeURIComponent(address.parse(inbox)) + suffix;
  const r = await fetcher(url, {
    method: "GET",
    headers: {
      Authorization: "Bearer " + apiKey.parse(key),
      Accept: "application/json",
    },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok || !r.body) throw Error("AgentMail request failed");
  const reader = r.body.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 512 * 1024) {
        void reader.cancel().catch(() => undefined);
        throw Error("Response too large");
      }
      chunks.push(value);
    }
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  } finally {
    reader.releaseLock();
  }
}
/** No create, update, send, reply, arbitrary path or redirect capability. */
export const agentMailProvider = (
  fetcher: typeof fetch = fetch,
): MailProvider => ({
  verify: async (inbox, key) =>
    identity.parse(await get(fetcher, inbox, key, "")),
  read: async (inbox, key) =>
    messageList.parse(await get(fetcher, inbox, key, "/messages?limit=20")),
});

import "server-only";
import {
  address,
  apiKey,
  identity,
  messageList,
  messageId,
  messageDetail,
  draft,
  sendReceipt,
} from "./contract";
import type { z } from "zod";
const base = "https://api.agentmail.to/v0/inboxes/";
export type MailProvider = {
  verify: (
    inbox: string,
    key: string,
  ) => Promise<{ inbox_id: string; email: string }>;
  read: (inbox: string, key: string) => Promise<unknown>;
};
export type MailDispatchProvider = MailProvider & {
  detail: (inbox: string, key: string, id: string) => Promise<unknown>;
  send: (
    inbox: string,
    key: string,
    payload: z.infer<typeof draft>,
    idem: string,
  ) => Promise<unknown>;
};
async function call(
  fetcher: typeof fetch,
  inbox: string,
  key: string,
  suffix: string,
  post?: { payload: z.infer<typeof draft>; idem: string },
) {
  const url = base + encodeURIComponent(address.parse(inbox)) + suffix;
  const headers: Record<string, string> = {
    Authorization: "Bearer " + apiKey.parse(key),
    Accept: "application/json",
  };
  if (post) {
    headers["Content-Type"] = "application/json";
    headers["Idempotency-Key"] = post.idem;
  }
  const r = await fetcher(url, {
    method: post ? "POST" : "GET",
    headers,
    ...(post
      ? {
          body: JSON.stringify({
            to: [post.payload.to],
            subject: post.payload.subject,
            text: post.payload.text,
            track_opens: false,
          }),
        }
      : {}),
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
/** Fixed scoped endpoints only. Dispatch is called by the approval service, never a model tool. */
export const agentMailProvider = (
  fetcher: typeof fetch = fetch,
): MailDispatchProvider => ({
  verify: async (inbox, key) =>
    identity.parse(await call(fetcher, inbox, key, "")),
  read: async (inbox, key) =>
    messageList.parse(await call(fetcher, inbox, key, "/messages?limit=20")),
  detail: async (inbox, key, id) =>
    messageDetail.parse(
      await call(
        fetcher,
        inbox,
        key,
        "/messages/" + encodeURIComponent(messageId.parse(id)),
      ),
    ),
  send: async (inbox, key, payload, idem) => {
    if (!/^[a-f0-9-]{36}$/.test(idem)) throw Error("Invalid action identity");
    return sendReceipt.parse(
      await call(fetcher, inbox, key, "/messages/send", {
        payload: draft.parse(payload),
        idem,
      }),
    );
  },
});

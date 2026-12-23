import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyStandardWebhook } from "~/server/clients/webhooks/verify-standard-webhook";

const key = randomBytes(24);
const secret = `whsec_${key.toString("base64")}`;
const now = new Date("2026-12-17T12:00:00Z");
const rawBody = JSON.stringify({ type: "message.received" });

const sign = (id: string, timestamp: string, body: string, signingKey = key) =>
  `v1,${createHmac("sha256", signingKey).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

const headersFor = (input: {
  id?: string;
  timestamp?: string;
  signature?: string;
}) => {
  const headers = new Headers();
  if (input.id !== undefined) headers.set("webhook-id", input.id);
  if (input.timestamp !== undefined)
    headers.set("webhook-timestamp", input.timestamp);
  if (input.signature !== undefined)
    headers.set("webhook-signature", input.signature);
  return headers;
};

const seconds = (date: Date) => String(Math.floor(date.getTime() / 1000));

describe("verifyStandardWebhook", () => {
  it("accepts a valid signature", () => {
    const timestamp = seconds(now);
    const headers = headersFor({
      id: "msg_1",
      timestamp,
      signature: sign("msg_1", timestamp, rawBody),
    });
    expect(verifyStandardWebhook({ secret, headers, rawBody, now })).toBe(true);
  });

  it("rejects a tampered body", () => {
    const timestamp = seconds(now);
    const headers = headersFor({
      id: "msg_1",
      timestamp,
      signature: sign("msg_1", timestamp, rawBody),
    });
    expect(
      verifyStandardWebhook({
        secret,
        headers,
        rawBody: rawBody.replace("received", "deleted"),
        now,
      }),
    ).toBe(false);
  });

  it("rejects a timestamp 6 minutes old", () => {
    const timestamp = seconds(new Date(now.getTime() - 6 * 60 * 1000));
    const headers = headersFor({
      id: "msg_1",
      timestamp,
      signature: sign("msg_1", timestamp, rawBody),
    });
    expect(verifyStandardWebhook({ secret, headers, rawBody, now })).toBe(
      false,
    );
  });

  it("rejects a timestamp 6 minutes ahead", () => {
    const timestamp = seconds(new Date(now.getTime() + 6 * 60 * 1000));
    const headers = headersFor({
      id: "msg_1",
      timestamp,
      signature: sign("msg_1", timestamp, rawBody),
    });
    expect(verifyStandardWebhook({ secret, headers, rawBody, now })).toBe(
      false,
    );
  });

  it("rejects missing headers", () => {
    const timestamp = seconds(now);
    const signature = sign("msg_1", timestamp, rawBody);
    for (const headers of [
      headersFor({ timestamp, signature }),
      headersFor({ id: "msg_1", signature }),
      headersFor({ id: "msg_1", timestamp }),
    ]) {
      expect(verifyStandardWebhook({ secret, headers, rawBody, now })).toBe(
        false,
      );
    }
  });

  it("accepts when one of several signatures matches", () => {
    const timestamp = seconds(now);
    const stale = sign("msg_1", timestamp, rawBody, randomBytes(24));
    const headers = headersFor({
      id: "msg_1",
      timestamp,
      signature: `${stale} v1a,ignored ${sign("msg_1", timestamp, rawBody)}`,
    });
    expect(verifyStandardWebhook({ secret, headers, rawBody, now })).toBe(true);
  });

  it("rejects a signature made with the secret string instead of its decoded key", () => {
    const timestamp = seconds(now);
    const headers = headersFor({
      id: "msg_1",
      timestamp,
      signature: sign("msg_1", timestamp, rawBody, Buffer.from(secret)),
    });
    expect(verifyStandardWebhook({ secret, headers, rawBody, now })).toBe(
      false,
    );
  });
});

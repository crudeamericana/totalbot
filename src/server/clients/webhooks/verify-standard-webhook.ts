import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const toleranceSeconds = 5 * 60;
const secretPrefix = "whsec_";

/** Standard Webhooks check, as Photon signs: the HMAC key is the Base64 after `whsec_`. Composio's key differs; use its SDK. */
export const verifyStandardWebhook = (input: {
  secret: string;
  headers: Headers;
  rawBody: string;
  now: Date;
}): boolean => {
  const id = input.headers.get("webhook-id");
  const timestamp = input.headers.get("webhook-timestamp");
  const signatures = input.headers.get("webhook-signature");
  if (!id || !timestamp || !signatures) return false;
  if (!/^\d+$/.test(timestamp)) return false;
  const ageSeconds = Math.abs(
    input.now.getTime() / 1000 - Number.parseInt(timestamp, 10),
  );
  if (ageSeconds > toleranceSeconds) return false;

  const encodedKey = input.secret.startsWith(secretPrefix)
    ? input.secret.slice(secretPrefix.length)
    : input.secret;
  const expected = createHmac("sha256", Buffer.from(encodedKey, "base64"))
    .update(`${id}.${timestamp}.${input.rawBody}`)
    .digest();
  return signatures.split(" ").some((entry) => {
    const [version, signature] = entry.split(",");
    if (version !== "v1" || signature === undefined) return false;
    const received = Buffer.from(signature, "base64");
    return (
      received.length === expected.length && timingSafeEqual(received, expected)
    );
  });
};

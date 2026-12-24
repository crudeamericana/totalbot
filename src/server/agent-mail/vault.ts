import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
const key = (secret: string) =>
  Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret),
      Buffer.from("zipbot-agent-mail-v1"),
      Buffer.from("mail-credential-encryption"),
      32,
    ),
  );
const aad = (owner: string, inbox: string) =>
  Buffer.from(JSON.stringify([1, owner, inbox]));
export function seal(
  secret: string,
  owner: string,
  inbox: string,
  value: string,
) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(secret), iv);
  c.setAAD(aad(owner, inbox));
  const cipher = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), cipher]
    .map((x) => x.toString("base64url"))
    .join(".");
}
export function unseal(
  secret: string,
  owner: string,
  inbox: string,
  value: string,
) {
  const parts = value.split(".");
  if (
    parts.length !== 3 ||
    parts.some((x) => !x || !/^[A-Za-z0-9_-]+$/.test(x))
  )
    throw Error("Invalid credential");
  const [iv, tag, cipher] = parts.map((x) => Buffer.from(x, "base64url"));
  if (iv?.length !== 12 || tag?.length !== 16 || !cipher || cipher.length > 512)
    throw Error("Invalid credential");
  const d = createDecipheriv("aes-256-gcm", key(secret), iv);
  d.setAAD(aad(owner, inbox));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(cipher), d.final()]).toString("utf8");
}

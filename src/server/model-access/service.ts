import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "~/env";
import type { PrismaClient } from "~/generated/prisma/client";
import { seal, unseal } from "~/server/agent-mail/vault";
import { lockUsageOwner } from "~/server/usage/service";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const rand = () => randomBytes(32).toString("base64url");
const keyScope = "openrouter-model-key-v1",
  verifierScope = "openrouter-pkce-v1";
const token = z.string().regex(/^[A-Za-z0-9._~-]{20,512}$/);
const keySchema = z.object({
  key: z.string().regex(/^sk-or-[A-Za-z0-9_-]{20,200}$/),
});
export const freeDefault = () => env.ZIPBOT_MODEL_MODE === "openrouter_free";

export function checkedOrigin(value: string) {
  const u = new URL(value);
  if (
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(u.hostname))
    )
  )
    throw Error("A secure ZipBot origin is required");
  return u.origin;
}
export const status = async (db: PrismaClient, ownerId: string) => {
  const row = await db.zipbotModelAccess.findUnique({
    where: { ownerId },
    select: { freeSelected: true, sealedKey: true },
  });
  return {
    mode: freeDefault() || row?.freeSelected ? "free" : "gateway",
    connected: !!row?.sealedKey,
    gatewayAvailable: !freeDefault(),
  } as const;
};
export async function startFree(
  db: PrismaClient,
  ownerId: string,
  sessionId: string,
  origin: string,
  secret: string,
  now = new Date(),
) {
  const state = rand(),
    verifier = rand(),
    version = randomUUID();
  const callback = new URL("/api/model-access/callback", checkedOrigin(origin));
  const url = new URL("https://openrouter.ai/auth");
  url.searchParams.set("callback_url", callback.href);
  url.searchParams.set(
    "code_challenge",
    createHash("sha256").update(verifier).digest("base64url"),
  );
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("key_label", "ZipBot Free");
  const pending = {
    version,
    stateHash: hash(state),
    sealedVerifier: seal(secret, ownerId, verifierScope, verifier),
    sessionHash: hash(sessionId),
    expiresAt: new Date(now.getTime() + 10 * 60000),
  };
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await tx.zipbotModelAccess.upsert({
      where: { ownerId },
      create: { ownerId, ...pending },
      update: pending,
    });
  });
  return url.href;
}
export async function finishFree(
  db: PrismaClient,
  ownerId: string,
  sessionId: string,
  rawState: string,
  rawCode: string,
  secret: string,
  transport: typeof fetch = fetch,
  now = new Date(),
) {
  const state = token.parse(rawState),
    code = token.parse(rawCode);
  // Atomically take the one-time exchange. A second callback, foreign session or old flow cannot consume it.
  const pending = await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    const row = await tx.zipbotModelAccess.findUnique({ where: { ownerId } });
    if (
      !row ||
      row.stateHash !== hash(state) ||
      row.sessionHash !== hash(sessionId) ||
      !row.expiresAt ||
      row.expiresAt <= now ||
      !row.sealedVerifier
    )
      throw Error("Connect again");
    const verifier = unseal(secret, ownerId, verifierScope, row.sealedVerifier);
    await tx.zipbotModelAccess.update({
      where: { ownerId },
      data: {
        stateHash: null,
        sealedVerifier: null,
        sessionHash: null,
        expiresAt: null,
      },
    });
    return { version: row.version, verifier };
  });
  const response = await transport("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: pending.verifier,
      code_challenge_method: "S256",
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("Connect again");
  const text = await response.text();
  if (text.length > 16384) throw Error("Connect again");
  const { key } = keySchema.parse(JSON.parse(text));
  const updated = await db.zipbotModelAccess.updateMany({
    where: { ownerId, version: pending.version },
    data: {
      freeSelected: true,
      sealedKey: seal(secret, ownerId, keyScope, key),
    },
  });
  if (updated.count !== 1) throw Error("Connect again");
}
export async function disconnectFree(db: PrismaClient, ownerId: string) {
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    // No silent paid fallback. Explicitly selecting free remains free when disconnected.
    await tx.zipbotModelAccess.upsert({
      where: { ownerId },
      create: { ownerId, version: randomUUID(), freeSelected: true },
      update: {
        version: randomUUID(),
        freeSelected: true,
        sealedKey: null,
        stateHash: null,
        sealedVerifier: null,
        sessionHash: null,
        expiresAt: null,
      },
    });
  });
}
export async function readKey(
  db: PrismaClient,
  ownerId: string,
  secret: string,
) {
  const row = await db.zipbotModelAccess.findUnique({
    where: { ownerId },
    select: { sealedKey: true, freeSelected: true },
  });
  if (!row?.sealedKey || !row.freeSelected) return null;
  return unseal(secret, ownerId, keyScope, row.sealedKey);
}

export async function selectExistingGateway(db: PrismaClient, ownerId: string) {
  if (freeDefault())
    throw Error("Gateway has not been configured on this installation");
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await tx.zipbotModelAccess.upsert({
      where: { ownerId },
      create: { ownerId, version: randomUUID(), freeSelected: false },
      update: {
        version: randomUUID(),
        freeSelected: false,
        sealedKey: null,
        stateHash: null,
        sealedVerifier: null,
        sessionHash: null,
        expiresAt: null,
      },
    });
  });
}

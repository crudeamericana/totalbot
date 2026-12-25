import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "~/env";
import type { PrismaClient } from "~/generated/prisma/client";
import { seal, unseal } from "~/server/agent-mail/vault";
import { localConfigured, localModelStatus } from "./local-model";
import { lockUsageOwner } from "~/server/usage/service";
import {
  reserveProviderInLockedTransaction,
  type FreeProvider,
} from "./provider-quota";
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
  if (localConfigured()) {
    const local = await localModelStatus();
    return {
      mode: "local",
      connected: local.ready,
      openrouterConnected: false,
      groqConnected: false,
      gatewayAvailable: false,
      local: true,
      localModel: local.model,
    } as const;
  }
  const row = await db.zipbotModelAccess.findUnique({
    where: { ownerId },
    select: {
      freeSelected: true,
      sealedKey: true,
      byokSelected: true,
      byokSealedKey: true,
      groqSealedKey: true,
      groqConfirmedAt: true,
    },
  });
  const mode = row?.byokSelected
    ? "byok"
    : freeDefault() || row?.freeSelected
      ? "free"
      : "gateway";
  const groqConnected =
    !!row?.groqSealedKey &&
    !!row.groqConfirmedAt &&
    Date.now() - row.groqConfirmedAt.getTime() < 30 * 86400000;
  return {
    mode,
    connected:
      mode === "byok"
        ? !!row?.byokSealedKey
        : !!row?.sealedKey || groqConnected,
    openrouterConnected: !!row?.sealedKey,
    groqConnected,
    gatewayAvailable: !freeDefault(),
    local: env.ZIPBOT_LOCAL_WEB_ONLY === "1",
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
// Bound the provider response while reading, not after allocating its body.
async function readAuthorizationResponse(response: Response) {
  const limit = 16_384;
  const length = response.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > limit)) {
    await response.body?.cancel().catch(() => undefined);
    throw Error("Connect again");
  }
  if (!response.body) throw Error("Connect again");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const received = { size: 0, text: "" };
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      received.size += chunk.value.byteLength;
      if (received.size > limit) throw Error("Connect again");
      received.text += decoder.decode(chunk.value, { stream: true });
    }
    return received.text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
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
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw Error("Connect again");
  }
  const text = await readAuthorizationResponse(response);
  const { key } = keySchema.parse(JSON.parse(text));
  const updated = await db.zipbotModelAccess.updateMany({
    where: { ownerId, version: pending.version },
    data: {
      freeSelected: true,
      byokSelected: false,
      byokSealedKey: null,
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
        byokSelected: false,
        byokSealedKey: null,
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
        byokSelected: false,
        byokSealedKey: null,
        groqSealedKey: null,
        groqConfirmedAt: null,
        sealedKey: null,
        stateHash: null,
        sealedVerifier: null,
        sessionHash: null,
        expiresAt: null,
      },
    });
  });
}

const groqScope = "groq-credential-v1",
  byokScope = "gateway-byok-v1";
const groqKey = z.string().regex(/^gsk_[A-Za-z0-9_-]{20,200}$/);
const byokKey = z.string().regex(/^[A-Za-z0-9_.-]{20,256}$/);
export async function connectGroq(
  db: PrismaClient,
  ownerId: string,
  rawKey: string,
  secret: string,
  confirmed: boolean,
  eligibleDeveloper: boolean,
  transport: typeof fetch = fetch,
) {
  if (!confirmed || !eligibleDeveloper)
    throw Error(
      "Confirm eligible developer/business use and no-billing Free plan",
    );
  const key = groqKey.parse(rawKey);
  // The official model-list endpoint validates the key and pinned model without inference.
  // Billing tier is not exposed by this API; the explicit confirmation remains essential.
  const response = await transport("https://api.groq.com/openai/v1/models", {
    method: "GET",
    headers: { Authorization: "Bearer " + key },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("Groq key could not be verified");
  const raw = await response.text();
  if (raw.length > 262144) throw Error("Groq model list is unavailable");
  const models = z
    .object({ data: z.array(z.object({ id: z.string() })).max(1000) })
    .parse(JSON.parse(raw));
  if (!models.data.some((m) => m.id === "openai/gpt-oss-20b"))
    throw Error("Designated model unavailable");
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    const r = await tx.zipbotModelAccess.findUnique({ where: { ownerId } });
    if (!r?.freeSelected || !r.sealedKey || r.byokSelected)
      throw Error("Connect OpenRouter first");
    await tx.zipbotModelAccess.update({
      where: { ownerId },
      data: {
        groqSealedKey: seal(secret, ownerId, groqScope, key),
        groqConfirmedAt: new Date(),
      },
    });
  });
}
export async function disconnectGroq(db: PrismaClient, ownerId: string) {
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await tx.zipbotModelAccess.updateMany({
      where: { ownerId },
      data: { groqSealedKey: null, groqConfirmedAt: null },
    });
  });
}
export async function readGroqKey(
  db: PrismaClient,
  ownerId: string,
  secret: string,
) {
  const r = await db.zipbotModelAccess.findUnique({
    where: { ownerId },
    select: {
      freeSelected: true,
      byokSelected: true,
      groqSealedKey: true,
      groqConfirmedAt: true,
    },
  });
  if (
    !r?.freeSelected ||
    r.byokSelected ||
    !r.groqSealedKey ||
    !r.groqConfirmedAt ||
    Date.now() - r.groqConfirmedAt.getTime() >= 30 * 86400000
  )
    return null;
  return unseal(secret, ownerId, groqScope, r.groqSealedKey);
}
export async function connectByok(
  db: PrismaClient,
  ownerId: string,
  rawKey: string,
  secret: string,
  confirmed: boolean,
) {
  if (!confirmed) throw Error("Confirm your own provider's billing");
  const key = byokKey.parse(rawKey);
  const data = {
    version: randomUUID(),
    byokSelected: true,
    byokSealedKey: seal(secret, ownerId, byokScope, key),
    freeSelected: false,
    sealedKey: null,
    groqSealedKey: null,
    groqConfirmedAt: null,
    stateHash: null,
    sealedVerifier: null,
    sessionHash: null,
    expiresAt: null,
  };
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await tx.zipbotModelAccess.upsert({
      where: { ownerId },
      create: { ownerId, ...data },
      update: data,
    });
  });
}
export async function disconnectByok(db: PrismaClient, ownerId: string) {
  await db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    await tx.zipbotModelAccess.updateMany({
      where: { ownerId, byokSelected: true },
      data: {
        version: randomUUID(),
        byokSelected: false,
        byokSealedKey: null,
        freeSelected: true,
      },
    });
  });
}
export async function readByokKey(
  db: PrismaClient,
  ownerId: string,
  secret: string,
) {
  const r = await db.zipbotModelAccess.findUnique({
    where: { ownerId },
    select: { byokSelected: true, byokSealedKey: true },
  });
  if (!r?.byokSelected || !r.byokSealedKey) return null;
  return unseal(secret, ownerId, byokScope, r.byokSealedKey);
}

// Atomically verify current selected credential and reserve this provider before dispatch.
export async function admitFreeProvider(
  db: PrismaClient,
  ownerId: string,
  secret: string,
  provider: FreeProvider,
) {
  return db.$transaction(async (tx) => {
    await lockUsageOwner(tx, ownerId);
    const r = await tx.zipbotModelAccess.findUnique({ where: { ownerId } });
    if (!r?.freeSelected || r.byokSelected) return null;
    const sealed =
      provider === "openrouter"
        ? r.sealedKey
        : r.groqConfirmedAt &&
            Date.now() - r.groqConfirmedAt.getTime() < 30 * 86400000
          ? r.groqSealedKey
          : null;
    if (!sealed) return null;
    const key = unseal(
      secret,
      ownerId,
      provider === "openrouter" ? keyScope : groqScope,
      sealed,
    );
    await reserveProviderInLockedTransaction(tx, ownerId, provider);
    return key;
  });
}

import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { PrismaClient } from "~/generated/prisma/client";
import { BotstackError } from "~/server/errors";
import { readKey, readGroqKey, admitFreeProvider } from "./service";
import {
  blockProvider,
  providerUsage,
  FreeProviderLimit,
} from "./provider-quota";
export const FREE_MODEL = "openrouter/free";
export class FreeModelConnectionError extends BotstackError {
  readonly _tag = "FreeModelConnectionError";
  readonly userMessage =
    "Connect your free AI in Account → Model access before chatting.";
  readonly trpcCode = "BAD_REQUEST";
  constructor() {
    super("free AI not connected", {
      action: { kind: "link", label: "Connect free AI", href: "/model" },
    });
  }
}
// A fixed request boundary refuses paid/model overrides, arbitrary destinations, and redirects.
// Fetch the current owner's encrypted key at dispatch, never in a global provider cache.
export function freeTransport(
  db: PrismaClient,
  ownerId: string,
  secret: string,
  transport: typeof fetch = fetch,
): typeof fetch {
  return async (input, init) => {
    if (typeof input !== "string" && !(input instanceof URL))
      throw Error("Unexpected model request");
    if (
      new URL(input).href !== "https://openrouter.ai/api/v1/chat/completions" ||
      init?.method !== "POST" ||
      typeof init.body !== "string"
    )
      throw Error("Unexpected model request");
    const body = JSON.parse(init.body);
    if (
      body.model !== FREE_MODEL ||
      body.models ||
      body.plugins ||
      body.transforms ||
      body.web_search_options ||
      body.route ||
      body.service_tier ||
      (body.modalities &&
        (!Array.isArray(body.modalities) ||
          body.modalities.some((m: unknown) => m !== "text"))) ||
      (body.tools &&
        (!Array.isArray(body.tools) ||
          body.tools.some((t: { type?: string }) => t?.type !== "function")))
    )
      throw Error("Only the free router is allowed");
    const key = await admitFreeProvider(db, ownerId, secret, "openrouter");
    if (!key) throw new FreeModelConnectionError();
    body.provider = {
      data_collection: "deny",
      require_parameters: true,
      max_price: { prompt: 0, completion: 0, request: 0, image: 0 },
    };
    // Do not send ZipBot application attribution, extra credentials or arbitrary provider headers.
    const safeHeaders = {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    };
    const result = await transport(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        ...init,
        headers: safeHeaders,
        body: JSON.stringify(body),
        redirect: "error",
        cache: "no-store",
      },
    );
    if (!result.ok) {
      if (result.status === 429 || result.status === 402)
        await blockProvider(
          db,
          ownerId,
          "openrouter",
          result.status === 402
            ? 86400
            : Number(result.headers.get("Retry-After")) || 60,
        );
      // Keep provider error content (which may include user data) out of application logs.
      const message =
        result.status === 429
          ? "Free AI is currently at its limit. Try again later."
          : "Free AI is unavailable; no paid model was attempted.";
      return new Response(
        JSON.stringify({ error: { message, type: "free_model_unavailable" } }),
        {
          status: result.status,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    return result;
  };
}
export function freeModel(db: PrismaClient, ownerId: string, secret: string) {
  return createOpenAICompatible({
    name: "zipbot-free",
    baseURL: "https://openrouter.ai/api/v1",
    includeUsage: true,
    fetch: freeTransport(db, ownerId, secret),
  }).chatModel(FREE_MODEL);
}

export const GROQ_MODEL = "openai/gpt-oss-20b";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export function groqTransport(
  db: PrismaClient,
  ownerId: string,
  secret: string,
  transport: typeof fetch = fetch,
): typeof fetch {
  return async (input, init) => {
    if (
      (typeof input !== "string" && !(input instanceof URL)) ||
      new URL(input).href !== GROQ_URL ||
      init?.method !== "POST" ||
      typeof init.body !== "string"
    )
      throw Error("Unexpected Groq request");
    const body = JSON.parse(init.body);
    if (
      body.model !== GROQ_MODEL ||
      body.models ||
      body.plugins ||
      body.route ||
      body.search_settings ||
      body.compound_custom ||
      body.functions ||
      (body.tools &&
        (!Array.isArray(body.tools) ||
          body.tools.some((t: { type?: string }) => t?.type !== "function")))
    )
      throw Error(
        "Only local function tools on the designated Groq model are allowed",
      );
    const key = await admitFreeProvider(db, ownerId, secret, "groq");
    if (!key) throw new FreeModelConnectionError();
    // Use the ordinary on-demand endpoint, never provider-hosted tools or priority/flex billing.
    body.service_tier = "on_demand";
    const requested = body.max_completion_tokens ?? body.max_tokens;
    body.max_completion_tokens =
      typeof requested === "number" ? Math.min(requested, 2048) : 2048;
    delete body.max_tokens;
    const result = await transport(GROQ_URL, {
      ...init,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      cache: "no-store",
    });
    if (!result.ok) {
      if (result.status === 429 || result.status === 402)
        await blockProvider(
          db,
          ownerId,
          "groq",
          result.status === 402
            ? 86400
            : Number(result.headers.get("Retry-After")) || 60,
        );
      return Response.json(
        {
          error: {
            message:
              "Groq is unavailable or limited; no retry or paid fallback was attempted.",
            type: "free_model_unavailable",
          },
        },
        { status: result.status },
      );
    }
    return result;
  };
}
export function groqModel(db: PrismaClient, ownerId: string, secret: string) {
  return createOpenAICompatible({
    name: "zipbot-groq-free",
    baseURL: "https://api.groq.com/openai/v1",
    includeUsage: true,
    fetch: groqTransport(db, ownerId, secret),
  }).chatModel(GROQ_MODEL);
}
export async function chooseFreeModel(
  db: PrismaClient,
  ownerId: string,
  secret: string,
) {
  const [router, groq, usage] = await Promise.all([
    readKey(db, ownerId, secret),
    readGroqKey(db, ownerId, secret),
    providerUsage(db, ownerId),
  ]);
  if (
    router &&
    !usage.openrouter.blocked &&
    usage.openrouter.admitted < usage.openrouter.limit
  )
    return freeModel(db, ownerId, secret);
  if (groq && !usage.groq.blocked && usage.groq.admitted < usage.groq.limit)
    return groqModel(db, ownerId, secret);
  if (!router && !groq) throw new FreeModelConnectionError();
  throw new FreeProviderLimit();
}

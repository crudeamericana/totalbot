import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { PrismaClient } from "~/generated/prisma/client";
import { BotstackError } from "~/server/errors";
import { readKey } from "./service";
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
      body.route
    )
      throw Error("Only the free router is allowed");
    const key = await readKey(db, ownerId, secret);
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

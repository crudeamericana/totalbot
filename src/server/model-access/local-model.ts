import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { env } from "~/env";
import { BotstackError } from "~/server/errors";
import catalog from "~/shared/local-models.json";

const LOCAL_ORIGIN = "http://127.0.0.1:11435";
const CHAT = LOCAL_ORIGIN + "/v1/chat/completions";
const MAX_OUTPUT = 1536;
const MAX_INPUT_BYTES = 96 * 1024;
type CatalogEntry = (typeof catalog)[number];
export const localConfigured = () => env.ZIPBOT_MODEL_MODE === "ollama_local";
export class LocalModelError extends BotstackError {
  readonly _tag = "LocalModelError";
  readonly trpcCode = "BAD_REQUEST";
  readonly userMessage =
    "Your local AI is unavailable. Keep the ZipBot local setup terminal running, or restart python setup.py --local-models. No cloud AI was used.";
  constructor() {
    super("local model unavailable", {
      action: {
        kind: "link",
        label: "Local model setup",
        href: "/model/local",
      },
    });
  }
}

function currentModel(): CatalogEntry {
  const entry = catalog.find((model) => model.id === env.ZIPBOT_LOCAL_MODEL);
  if (
    !localConfigured() ||
    env.ZIPBOT_LOCAL_WEB_ONLY !== "1" ||
    env.VERCEL ||
    env.VERCEL_OIDC_TOKEN ||
    env.BETTER_AUTH_URL !== "http://localhost:3000" ||
    !entry
  )
    throw new LocalModelError();
  for (const value of [env.DATABASE_URL, env.REDIS_URL]) {
    const host = value ? new URL(value).hostname : "";
    if (!["localhost", "127.0.0.1", "[::1]"].includes(host))
      throw new LocalModelError();
  }
  return entry;
}

// Verify the exact manifest tag and tool support rather than treating a
// remotely accessible or repointed Ollama server as an authorized model.
async function checkedModel(transport: typeof fetch): Promise<CatalogEntry> {
  const entry = currentModel();
  const metadata = async (path: "/api/tags" | "/api/show", body?: object) => {
    const response = await transport(LOCAL_ORIGIN + path, {
      method: body ? "POST" : "GET",
      ...(body
        ? {
            body: JSON.stringify(body),
            headers: { "Content-Type": "application/json" },
          }
        : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) throw new LocalModelError();
    const raw = await response.text();
    if (raw.length > 4 * 1024 * 1024) throw new LocalModelError();
    return JSON.parse(raw);
  };
  try {
    const tags = await metadata("/api/tags");
    if (
      !Array.isArray(tags?.models) ||
      !tags.models.some(
        (m: {
          name?: string;
          digest?: string;
          remote_model?: string;
          remote_host?: string;
        }) =>
          m.name === entry.id &&
          typeof m.digest === "string" &&
          m.digest.replace(/^sha256:/, "") === entry.digest &&
          !m.remote_model &&
          !m.remote_host,
      )
    )
      throw new LocalModelError();
    const shown = await metadata("/api/show", { model: entry.id });
    if (
      !Array.isArray(shown?.capabilities) ||
      !shown.capabilities.includes("tools") ||
      shown.remote_model ||
      shown.remote_host
    )
      throw new LocalModelError();
    return entry;
  } catch {
    throw new LocalModelError();
  }
}
export async function localModelStatus(transport: typeof fetch = fetch) {
  try {
    const entry = await checkedModel(transport);
    return { ready: true, model: entry.name };
  } catch {
    return {
      ready: false,
      model: catalog.find((m) => m.id === env.ZIPBOT_LOCAL_MODEL)?.name ?? null,
    };
  }
}

const fields = new Set([
  "model",
  "messages",
  "tools",
  "tool_choice",
  "temperature",
  "top_p",
  "max_tokens",
  "max_completion_tokens",
  "stream",
  "stream_options",
  "stop",
  "response_format",
  "frequency_penalty",
  "presence_penalty",
  "seed",
  "n",
]);

export function localTransport(transport: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const entry = currentModel();
    if (
      (typeof input !== "string" && !(input instanceof URL)) ||
      new URL(input).href !== CHAT ||
      init?.method !== "POST" ||
      typeof init.body !== "string" ||
      Buffer.byteLength(init.body, "utf8") > MAX_INPUT_BYTES
    )
      throw new LocalModelError();
    let body: Record<string, any>;
    try {
      body = JSON.parse(init.body);
    } catch {
      throw new LocalModelError();
    }
    if (
      !body ||
      body.model !== entry.id ||
      Object.keys(body).some((key) => !fields.has(key)) ||
      !Array.isArray(body.messages) ||
      body.messages.length === 0 ||
      body.messages.some(
        (m: { content?: unknown }) =>
          m.content != null &&
          typeof m.content !== "string" &&
          (!Array.isArray(m.content) ||
            m.content.some(
              (p) => p?.type !== "text" || typeof p.text !== "string",
            )),
      ) ||
      (body.n !== undefined && body.n !== 1) ||
      (body.tools !== undefined &&
        (!Array.isArray(body.tools) ||
          body.tools.some((t: { type?: string }) => t?.type !== "function")))
    )
      throw new LocalModelError();
    // Only a verified model on the private runner can receive prompts.
    await checkedModel(transport);
    const requested = body.max_completion_tokens ?? body.max_tokens;
    body.max_tokens =
      typeof requested === "number" &&
      Number.isSafeInteger(requested) &&
      requested > 0
        ? Math.min(requested, MAX_OUTPUT)
        : MAX_OUTPUT;
    delete body.max_completion_tokens;
    // GPT-OSS uses the native Harmony template with tool calling; a low
    // reasoning budget leaves space for the answer in an 8K starter context.
    if (entry.id === "gpt-oss:20b") body.reasoning_effort = "low";
    // The lightest Qwen3 starter is intended for CPU/low-memory machines.
    // Ollama 0.40 maps "none" to Think=false for this model. Real streaming
    // testing exposed a long thinking loop after a tool result with the
    // default reasoning configuration; preserve the tool turn and answer.
    if (entry.id === "qwen3:4b-q4_K_M") body.reasoning_effort = "none";
    try {
      const signal = init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(300000)])
        : AbortSignal.timeout(300000);
      const result = await transport(CHAT, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        cache: "no-store",
        signal,
      });
      if (result.ok) return result;
      return Response.json(
        {
          error: {
            message: "Local model could not finish. No cloud fallback.",
            type: "local_model_unavailable",
          },
        },
        { status: result.status },
      );
    } catch {
      throw new LocalModelError();
    }
  };
}
export function localLanguageModel(transport: typeof fetch = fetch) {
  const entry = currentModel();
  return createOpenAICompatible({
    name: "zipbot-local",
    baseURL: LOCAL_ORIGIN + "/v1",
    includeUsage: true,
    fetch: localTransport(transport),
  }).chatModel(entry.id);
}

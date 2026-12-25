import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { createHash } from "node:crypto";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, streamText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { createTestDb } from "~/server/testing/test-db";
import {
  checkedOrigin,
  disconnectFree,
  finishFree,
  readKey,
  startFree,
  status,
  connectGroq,
  disconnectGroq,
  connectByok,
  disconnectByok,
  readByokKey,
  readGroqKey,
} from "./service";
import {
  freeTransport,
  FREE_MODEL,
  GROQ_MODEL,
  chooseFreeModel,
  groqTransport,
} from "./model";
import {
  reserveProvider,
  providerUsage,
  blockProvider,
} from "./provider-quota";
import { setDailyLimit, usageStatus } from "~/server/usage/service";
const secret = "synthetic-test-secret".padEnd(45, "x");
const fixtureKey = "sk-or-v1-synthetic-fixture-key-000000000000";
const code = "synthetic-auth-code-00000000000000";
describe("card-free model access", () => {
  let t: Awaited<ReturnType<typeof createTestDb>>;
  beforeAll(async () => {
    t = await createTestDb();
  }, 60000);
  beforeEach(async () => {
    await t.reset();
    for (const id of ["owner", "other"])
      await t.db.user.create({
        data: { id, name: id, email: id + "@example.test" },
      });
  });
  afterAll(async () => {
    await t?.close();
  });
  async function begin(
    owner = "owner",
    session = "session-1",
    now = new Date(),
  ) {
    return new URL(
      await startFree(t.db, owner, session, "https://zip.example", secret, now),
    );
  }
  const success = () => vi.fn(async () => Response.json({ key: fixtureKey }));
  async function connect() {
    const url = await begin();
    await finishFree(
      t.db,
      "owner",
      "session-1",
      url.searchParams.get("state")!,
      code,
      secret,
      success(),
    );
  }
  it("binds callback to secure configured origin, session, owner and one-time state; stores only encrypted key", async () => {
    expect(() => checkedOrigin("http://zip.example")).toThrow();
    expect(() => checkedOrigin("https://zip.example/elsewhere")).toThrow();
    expect(checkedOrigin("http://localhost:3000")).toBe(
      "http://localhost:3000",
    );
    const url = await begin(),
      state = url.searchParams.get("state")!;
    expect(url.origin).toBe("https://openrouter.ai");
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("callback_url")).toBe(
      "https://zip.example/api/model-access/callback",
    );
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.href).not.toContain(fixtureKey);
    const transport = success();
    for (const [owner, session, nonce] of [
      ["other", "session-1", state],
      ["owner", "foreign", state],
      ["owner", "session-1", "wrong".padEnd(43, "x")],
    ]) {
      await expect(
        finishFree(t.db, owner!, session!, nonce!, code, secret, transport),
      ).rejects.toThrow();
    }
    expect(transport).not.toHaveBeenCalled();
    await finishFree(
      t.db,
      "owner",
      "session-1",
      state,
      code,
      secret,
      transport,
    );
    expect(transport).toHaveBeenCalledTimes(1);
    const [endpoint, init] = transport.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(endpoint).toBe("https://openrouter.ai/api/v1/auth/keys");
    expect(init.redirect).toBe("error");
    const sent = JSON.parse(init.body as string);
    expect(
      createHash("sha256").update(sent.code_verifier).digest("base64url"),
    ).toBe(url.searchParams.get("code_challenge"));
    expect(await readKey(t.db, "owner", secret)).toBe(fixtureKey);
    expect(await readKey(t.db, "other", secret)).toBeNull();
    const row = await t.db.zipbotModelAccess.findUnique({
      where: { ownerId: "owner" },
    });
    expect(JSON.stringify(row)).not.toContain(fixtureKey);
    expect(row?.sealedVerifier).toBeNull();
    expect(await status(t.db, "owner")).toMatchObject({
      mode: "free",
      connected: true,
    });
    await expect(
      finishFree(t.db, "owner", "session-1", state, code, secret, transport),
    ).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it("rejects oversized streamed OAuth responses without storing credentials and consumes the flow once", async () => {
    const url = await begin();
    const state = url.searchParams.get("state")!;
    const cancel = vi.fn();
    const transport = vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(16_385));
            },
            cancel,
          }),
        ),
    );
    await expect(
      finishFree(t.db, "owner", "session-1", state, code, secret, transport),
    ).rejects.toThrow();
    expect(cancel).toHaveBeenCalledOnce();
    expect(await readKey(t.db, "owner", secret)).toBeNull();
    await expect(
      finishFree(t.db, "owner", "session-1", state, code, secret, transport),
    ).rejects.toThrow();
    expect(transport).toHaveBeenCalledOnce();
  });
  it("expires callbacks, denies stale flows and disconnects without paid fallback", async () => {
    const old = await begin("owner", "session-1", new Date("2020-01-01"));
    const transport = success();
    await expect(
      finishFree(
        t.db,
        "owner",
        "session-1",
        old.searchParams.get("state")!,
        code,
        secret,
        transport,
      ),
    ).rejects.toThrow();
    const a = await begin();
    await begin();
    await expect(
      finishFree(
        t.db,
        "owner",
        "session-1",
        a.searchParams.get("state")!,
        code,
        secret,
        transport,
      ),
    ).rejects.toThrow();
    await connect();
    await setDailyLimit(t.db, "owner", 999);
    expect(await usageStatus(t.db, "owner")).toMatchObject({
      dailyLimit: 50,
      mode: "default",
    });
    await disconnectFree(t.db, "owner");
    expect(await status(t.db, "owner")).toMatchObject({
      mode: "free",
      connected: false,
    });
    expect(await readKey(t.db, "owner", secret)).toBeNull();
  });
  it("enforces fixed free model, privacy, owner key and no redirect using actual AI SDK tool calls", async () => {
    await connect();
    const requests: Record<string, unknown>[] = [];
    const transport = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(input).toBe("https://openrouter.ai/api/v1/chat/completions");
        expect(init?.redirect).toBe("error");
        expect(new Headers(init?.headers).get("authorization")).toBe(
          "Bearer " + fixtureKey,
        );
        const body = JSON.parse(init!.body as string);
        requests.push(body);
        expect(body.model).toBe(FREE_MODEL);
        expect(body.provider).toEqual({
          data_collection: "deny",
          require_parameters: true,
          max_price: { prompt: 0, completion: 0, request: 0, image: 0 },
        });
        const message =
          requests.length === 1
            ? {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "tool_1",
                    type: "function",
                    function: { name: "lookup", arguments: '{"x":"fixture"}' },
                  },
                ],
              }
            : { role: "assistant", content: "Synthetic result" };
        return Response.json({
          id: "mock",
          created: 1,
          model: "free-fixture",
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message,
              finish_reason: requests.length === 1 ? "tool_calls" : "stop",
            },
          ],
          usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
        });
      },
    );
    const guarded = freeTransport(t.db, "owner", secret, transport);
    const provider = createOpenAICompatible({
      name: "test-free",
      baseURL: "https://openrouter.ai/api/v1",
      fetch: guarded,
    });
    const execute = vi.fn(async () => ({ ok: true }));
    const response = await generateText({
      model: provider.chatModel(FREE_MODEL),
      prompt: "Synthetic only",
      tools: {
        lookup: tool({ inputSchema: z.object({ x: z.string() }), execute }),
      },
      stopWhen: stepCountIs(2),
      maxRetries: 0,
    });
    expect(response.text).toBe("Synthetic result");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledTimes(2);
    for (const body of [
      { model: "openai/gpt-5" },
      { model: FREE_MODEL, models: ["paid/model"] },
      { model: FREE_MODEL, plugins: [{}] },
      { model: FREE_MODEL, tools: [{ type: "web_search" }] },
      { model: FREE_MODEL, web_search_options: {} },
      { model: FREE_MODEL, modalities: ["audio"] },
      { model: FREE_MODEL, service_tier: "priority" },
    ])
      await expect(
        guarded("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      ).rejects.toThrow();
    await expect(
      guarded("https://foreign.example/api/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({ model: FREE_MODEL }),
      }),
    ).rejects.toThrow();
    await disconnectFree(t.db, "owner");
    await expect(
      guarded("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({ model: FREE_MODEL }),
      }),
    ).rejects.toThrow();
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("streams through the fixed free route and does not retry or leak provider failures", async () => {
    await connect();
    const fixture = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        expect(JSON.parse(init!.body as string)).toMatchObject({
          model: FREE_MODEL,
          stream: true,
        });
        const parts = [
          {
            id: "s",
            object: "chat.completion.chunk",
            created: 1,
            model: "free-fixture",
            choices: [
              {
                index: 0,
                delta: { role: "assistant", content: "Hello" },
                finish_reason: null,
              },
            ],
          },
          {
            id: "s",
            object: "chat.completion.chunk",
            created: 1,
            model: "free-fixture",
            choices: [
              { index: 0, delta: { content: " Zip" }, finish_reason: "stop" },
            ],
            usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
          },
        ];
        return new Response(
          parts.map((p) => "data: " + JSON.stringify(p) + "\n\n").join("") +
            "data: [DONE]\n\n",
          { headers: { "Content-Type": "text/event-stream" } },
        );
      },
    );
    const make = (transport: typeof fetch) =>
      createOpenAICompatible({
        name: "free-test",
        baseURL: "https://openrouter.ai/api/v1",
        fetch: freeTransport(t.db, "owner", secret, transport),
      }).chatModel(FREE_MODEL);
    const stream = streamText({
      model: make(fixture),
      prompt: "synthetic",
      maxRetries: 0,
    });
    let output = "";
    for await (const chunk of stream.textStream) output += chunk;
    expect(output).toBe("Hello Zip");
    expect(fixture).toHaveBeenCalledTimes(1);
    const failure = vi.fn(
      async () => new Response("private provider response", { status: 429 }),
    );
    await expect(
      generateText({
        model: make(failure),
        prompt: "synthetic",
        maxRetries: 0,
      }),
    ).rejects.not.toThrow("private provider response");
    expect(failure).toHaveBeenCalledTimes(1);
  });
  it("adds optional Groq fuel only after explicit confirmation and key check, routes new turns without replay", async () => {
    await connect();
    const gsk = "gsk_synthetic-groq-key-000000000000";
    const models = vi.fn(async () =>
      Response.json({ data: [{ id: GROQ_MODEL }] }),
    );
    await expect(
      connectGroq(t.db, "owner", gsk, secret, false, true, models),
    ).rejects.toThrow();
    await expect(
      connectGroq(t.db, "owner", gsk, secret, true, false, models),
    ).rejects.toThrow();
    expect(models).not.toHaveBeenCalled();
    await connectGroq(t.db, "owner", gsk, secret, true, true, models);
    expect(models).toHaveBeenCalledTimes(1);
    const [url, init] = models.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.groq.com/openai/v1/models");
    expect(init.method).toBe("GET");
    expect(await readGroqKey(t.db, "owner", secret)).toBe(gsk);
    expect(await readGroqKey(t.db, "other", secret)).toBeNull();
    expect(await usageStatus(t.db, "owner")).toMatchObject({
      dailyLimit: 150,
      mode: "default",
    });
    expect((await chooseFreeModel(t.db, "owner", secret)).modelId).toBe(
      FREE_MODEL,
    );
    const rejected = vi.fn(
      async () =>
        new Response("private provider response", {
          status: 429,
          headers: { "Retry-After": "120" },
        }),
    );
    const openrouter = freeTransport(t.db, "owner", secret, rejected);
    const response = await openrouter(
      "https://openrouter.ai/api/v1/chat/completions",
      { method: "POST", body: JSON.stringify({ model: FREE_MODEL }) },
    );
    expect(response.status).toBe(429);
    expect(rejected).toHaveBeenCalledTimes(1);
    // No dispatch to a second provider inside the failed turn: selection happens on the next turn.
    expect((await chooseFreeModel(t.db, "owner", secret)).modelId).toBe(
      GROQ_MODEL,
    );
    expect((await providerUsage(t.db, "owner")).openrouter).toMatchObject({
      admitted: 1,
      blocked: true,
    });
    const g = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      expect(JSON.parse(init!.body as string)).toMatchObject({
        model: GROQ_MODEL,
        service_tier: "on_demand",
        max_completion_tokens: 2048,
      });
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer " + gsk,
      );
      return Response.json({
        id: "fixture",
        object: "chat.completion",
        created: 1,
        model: GROQ_MODEL,
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Groq fixture" },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
      });
    });
    const adapter = createOpenAICompatible({
      name: "groq-test",
      baseURL: "https://api.groq.com/openai/v1",
      fetch: groqTransport(t.db, "owner", secret, g),
    });
    expect(
      (
        await generateText({
          model: adapter.chatModel(GROQ_MODEL),
          prompt: "Synthetic",
          maxRetries: 0,
        })
      ).text,
    ).toBe("Groq fixture");
    expect(g).toHaveBeenCalledTimes(1);
    await expect(
      groqTransport(
        t.db,
        "owner",
        secret,
        g,
      )("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({
          model: GROQ_MODEL,
          tools: [{ type: "web_search" }],
        }),
      }),
    ).rejects.toThrow();
    expect(g).toHaveBeenCalledTimes(1);
    await disconnectGroq(t.db, "owner");
    expect(await readGroqKey(t.db, "owner", secret)).toBeNull();
    expect(await usageStatus(t.db, "owner")).toMatchObject({ dailyLimit: 50 });
    await expect(chooseFreeModel(t.db, "owner", secret)).rejects.toThrow();
  });
  it("keeps provider caps owner-scoped, atomic and independent of key rotation", async () => {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    await t.db.zipbotProviderDay.create({
      data: { ownerId: "owner", provider: "groq", day, admitted: 99 },
    });
    const attempts = await Promise.allSettled(
      Array.from({ length: 3 }, () =>
        reserveProvider(t.db, "owner", "groq", now),
      ),
    );
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await reserveProvider(t.db, "other", "groq", now);
    await reserveProvider(t.db, "owner", "openrouter", now);
    expect((await providerUsage(t.db, "owner", now)).groq.admitted).toBe(100);
    expect((await providerUsage(t.db, "other", now)).groq.admitted).toBe(1);
    await blockProvider(t.db, "owner", "openrouter", 60, now);
    expect((await providerUsage(t.db, "owner", now)).openrouter.blocked).toBe(
      true,
    );
    expect(
      (await providerUsage(t.db, "owner", new Date(now.getTime() + 61000)))
        .openrouter.blocked,
    ).toBe(false);
  });
  it("requires explicit BYOK consent, seals the owner key and disables free-provider dispatch on switch", async () => {
    await connect();
    const key = "vck_synthetic-owner-key-000000000";
    await expect(
      connectByok(t.db, "owner", key, secret, false),
    ).rejects.toThrow();
    await connectByok(t.db, "owner", key, secret, true);
    expect(await status(t.db, "owner")).toMatchObject({
      mode: "byok",
      connected: true,
    });
    expect(await readKey(t.db, "owner", secret)).toBeNull();
    expect(await readByokKey(t.db, "owner", secret)).toBe(key);
    expect(await readByokKey(t.db, "other", secret)).toBeNull();
    expect(
      JSON.stringify(
        await t.db.zipbotModelAccess.findUnique({
          where: { ownerId: "owner" },
        }),
      ),
    ).not.toContain(key);
    await disconnectByok(t.db, "owner");
    expect(await status(t.db, "owner")).toMatchObject({
      mode: "free",
      connected: false,
    });
  });
});

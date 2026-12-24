import { beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { generateText, streamText, stepCountIs, tool } from "ai";
import { z } from "zod";
import catalog from "~/shared/local-models.json";
const fixtures = vi.hoisted(() => ({
  env: {
    ZIPBOT_MODEL_MODE: "ollama_local",
    ZIPBOT_LOCAL_MODEL: "qwen3:4b-q4_K_M",
    ZIPBOT_LOCAL_WEB_ONLY: "1",
    VERCEL: undefined as string | undefined,
    BETTER_AUTH_URL: "http://localhost:3000",
    DATABASE_URL: "postgresql://u:p@127.0.0.1/db",
    REDIS_URL: "redis://localhost:6379",
  },
}));
vi.mock("~/env", () => ({ env: fixtures.env }));
import {
  localLanguageModel,
  localModelStatus,
  localTransport,
} from "./local-model";
const entry = catalog[0]!;
const origin = "http://127.0.0.1:11435",
  url = origin + "/v1/chat/completions";
const request = (body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
});
function stub(
  chat: (body: any) => Response | Promise<Response>,
  options: { digest?: string; remote?: boolean; tools?: boolean } = {},
) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
    if (input === origin + "/api/tags")
      return Response.json({
        models: [{ name: entry.id, digest: options.digest ?? entry.digest }],
      });
    if (input === origin + "/api/show")
      return Response.json({
        capabilities: options.tools === false ? ["completion"] : ["tools"],
        ...(options.remote ? { remote_host: "https://other.example" } : {}),
      });
    expect(input).toBe(url);
    return chat(JSON.parse(init!.body as string));
  });
}
describe("on-device local model dispatch", () => {
  beforeEach(() => {
    Object.assign(fixtures.env, {
      ZIPBOT_MODEL_MODE: "ollama_local",
      ZIPBOT_LOCAL_MODEL: entry.id,
      ZIPBOT_LOCAL_WEB_ONLY: "1",
      VERCEL: undefined,
      BETTER_AUTH_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://u:p@127.0.0.1/db",
      REDIS_URL: "redis://localhost:6379",
    });
  });
  it("looks up the pinned model and supports the actual SDK tool loop", async () => {
    let calls = 0;
    const transport = stub((body) => {
      expect(body.model).toBe(entry.id);
      expect(body.max_tokens).toBeLessThanOrEqual(1536);
      expect(body.reasoning_effort).toBe("none");
      calls++;
      return Response.json({
        id: "local-fixture",
        created: 1,
        model: entry.id,
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message:
              calls === 1
                ? {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "t1",
                        type: "function",
                        function: {
                          name: "lookup",
                          arguments: '{"x":"fixture"}',
                        },
                      },
                    ],
                  }
                : { role: "assistant", content: "Local synthetic result" },
            finish_reason: calls === 1 ? "tool_calls" : "stop",
          },
        ],
        usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
      });
    });
    expect(await localModelStatus(transport)).toEqual({
      ready: true,
      model: entry.name,
    });
    const execute = vi.fn(async () => ({ ok: true }));
    const res = await generateText({
      model: localLanguageModel(transport),
      prompt: "Synthetic",
      tools: {
        lookup: tool({ inputSchema: z.object({ x: z.string() }), execute }),
      },
      stopWhen: stepCountIs(2),
      maxRetries: 0,
    });
    expect(res.text).toBe("Local synthetic result");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(calls).toBe(2);
  });
  it("streams through only the local endpoint and rejects remote errors without retry", async () => {
    const transport = stub((body) => {
      expect(body.stream).toBe(true);
      const parts = [
        {
          id: "s",
          object: "chat.completion.chunk",
          created: 1,
          model: entry.id,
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
          model: entry.id,
          choices: [
            { index: 0, delta: { content: " local" }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
        },
      ];
      return new Response(
        parts.map((p) => "data: " + JSON.stringify(p) + "\n\n").join("") +
          "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } },
      );
    });
    let output = "";
    for await (const text of streamText({
      model: localLanguageModel(transport),
      prompt: "Synthetic",
      maxRetries: 0,
    }).textStream)
      output += text;
    expect(output).toBe("Hello local");
    const error = stub(
      () => new Response("private model error", { status: 503 }),
    );
    const response = await localTransport(error)(
      url,
      request({
        model: entry.id,
        messages: [{ role: "user", content: "fixture" }],
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private model error");
    expect(error.mock.calls.filter(([input]) => input === url)).toHaveLength(1);
  });
  it("refuses cloud URLs, non-reviewed model names, image URLs or hosted tools before dispatch", async () => {
    const transport = stub(() => Response.json({}));
    const send = localTransport(transport);
    const body = {
      model: entry.id,
      messages: [{ role: "user", content: "fixture" }],
    };
    for (const [target, data] of [
      ["https://other.example/v1/chat/completions", body],
      [url, { ...body, model: "unknown:cloud" }],
      [url, { ...body, tools: [{ type: "web_search" }] }],
      [url, { ...body, plugins: [{}] }],
      [
        url,
        {
          ...body,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: { url: "https://other.example/image" },
                },
              ],
            },
          ],
        },
      ],
    ] as const)
      await expect(send(target, request(data))).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
  });
  it("fails closed for missing or changed manifests, cloud model metadata and absent tools", async () => {
    for (const options of [
      { digest: "wrong" },
      { remote: true },
      { tools: false },
    ]) {
      const transport = stub(() => Response.json({}), options);
      await expect(
        localTransport(transport)(
          url,
          request({
            model: entry.id,
            messages: [{ role: "user", content: "fixture" }],
          }),
        ),
      ).rejects.toThrow();
      expect(transport.mock.calls.some(([input]) => input === url)).toBe(false);
    }
  });
  it("rejects a hosted installation and remote database even if a local model was specified", async () => {
    const transport = stub(() => Response.json({}));
    fixtures.env.VERCEL = "1";
    expect(await localModelStatus(transport)).toMatchObject({ ready: false });
    expect(() => localLanguageModel(transport)).toThrow();
    fixtures.env.VERCEL = undefined;
    fixtures.env.DATABASE_URL = "postgres://remote.example/db";
    expect(() => localLanguageModel(transport)).toThrow();
    fixtures.env.DATABASE_URL = "postgres://localhost/db?host=remote.example";
    expect(() => localLanguageModel(transport)).toThrow();
    expect(transport).not.toHaveBeenCalled();
  });

  it("uses a real loopback HTTP socket with a synthetic Ollama protocol server", async () => {
    const calls: string[] = [];
    const server = createServer(async (req, res) => {
      calls.push(req.url ?? "");
      res.setHeader("content-type", "application/json");
      if (req.url === "/api/tags")
        res.end(
          JSON.stringify({
            models: [{ name: entry.id, digest: entry.digest }],
          }),
        );
      else if (req.url === "/api/show")
        res.end(JSON.stringify({ capabilities: ["tools"] }));
      else if (req.url === "/v1/chat/completions") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw);
        if (body.model !== entry.id || req.headers.authorization) {
          res.statusCode = 400;
          res.end("{}");
          return;
        }
        res.end(
          JSON.stringify({
            id: "loopback",
            object: "chat.completion",
            created: 1,
            model: entry.id,
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content: "Synthetic local socket result",
                },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 },
          }),
        );
      } else {
        res.statusCode = 404;
        res.end("{}");
      }
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(11435, "127.0.0.1", resolve);
      });
      const result = await generateText({
        model: localLanguageModel(),
        prompt: "Synthetic only",
        maxRetries: 0,
      });
      expect(result.text).toBe("Synthetic local socket result");
      expect(calls).toEqual(["/api/tags", "/api/show", "/v1/chat/completions"]);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

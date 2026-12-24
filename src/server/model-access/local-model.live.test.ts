import { expect, it, vi } from "vitest";
import { streamText, stepCountIs, tool } from "ai";
import { z } from "zod";
vi.mock("~/env", () => ({
  env: {
    ZIPBOT_MODEL_MODE: "ollama_local",
    ZIPBOT_LOCAL_MODEL: "qwen3:4b-q4_K_M",
    ZIPBOT_LOCAL_WEB_ONLY: "1",
    VERCEL: undefined,
    VERCEL_OIDC_TOKEN: undefined,
    BETTER_AUTH_URL: "http://localhost:3000",
    DATABASE_URL: "postgres://fixture@127.0.0.1/test",
    REDIS_URL: "redis://127.0.0.1:6379",
  },
}));
import { localLanguageModel, localModelStatus } from "./local-model";
// Explicit opt-in; needs a prestarted private runner with the pinned Qwen3 weights.
// No model download, user account, external tool, or cloud inference occurs here.
it.skipIf(process.env.ZIPBOT_RUN_LIVE_LOCAL_SMOKE !== "1")(
  "streams real local inference and a synthetic tool round trip via ZipBot's adapter",
  async () => {
    expect(await localModelStatus()).toMatchObject({ ready: true });
    const clock = performance.now();
    const execute = vi.fn(async () => ({ value: "ZIP-441" }));
    const r = streamText({
      model: localLanguageModel(),
      temperature: 0,
      maxOutputTokens: 512,
      maxRetries: 0,
      prompt:
        "Call test_lookup to get the synthetic value for Tacoma. Then reply with that exact value; do not guess it.",
      tools: {
        test_lookup: tool({
          description: "Returns the synthetic test value for a city",
          inputSchema: z.strictObject({ city: z.literal("Tacoma") }),
          execute,
        }),
      },
      stopWhen: stepCountIs(2),
      abortSignal: AbortSignal.timeout(240000),
    });
    let text = "";
    for await (const part of r.textStream) text += part;
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls).toHaveLength(1);
    expect(await r.finishReason).toBe("stop");
    expect(text).toContain("ZIP-441");
    console.info(
      `Verified local streamed tool round trip in ${Math.round(performance.now() - clock)}ms`,
    );
  },
  250000,
);

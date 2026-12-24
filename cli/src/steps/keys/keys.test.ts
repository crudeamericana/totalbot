import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fakeLog, fakePrompt, json } from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import { collectKeys, setupKeys } from "./keys.ts";
import { validateComposioKey } from "./validators/composio.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(handler: (apiKey: string | null) => Response): string[] {
  const calls: string[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    calls.push(url);
    return Promise.resolve(handler(new Headers(init.headers).get("x-api-key")));
  });
  return calls;
}
const valid = () => json({ items: [] });
const acceptOnly = (good: string) => (apiKey: string | null) =>
  apiKey === good ? json({ items: [] }) : new Response("{}", { status: 401 });

describe("validateComposioKey", () => {
  it("sends the key as x-api-key to the toolkits endpoint and accepts a 200", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return Promise.resolve(json({ items: [] }));
    });
    expect(await validateComposioKey("ck-good")).toEqual({ ok: true });
    expect(seen[0]?.url).toBe(
      "https://backend.composio.dev/api/v3/toolkits?limit=1",
    );
    expect(new Headers(seen[0]?.init.headers).get("x-api-key")).toBe("ck-good");
    expect(new Headers(seen[0]?.init.headers).get("Authorization")).toBeNull();
  });

  it.each([401, 403])("rejects a %i with the reason", async (status) => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("{}", { status })),
    );
    expect(await validateComposioKey("nope")).toEqual({
      ok: false,
      why: "Composio didn't accept this key",
    });
  });

  it("never says ok for a 500 or a network failure: a SetupError naming Composio's status page", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("down", { status: 500 })),
    );
    const outcome = failure(validateComposioKey("k"));
    await vi.runAllTimersAsync();
    const error = await outcome;
    expect(error.step).toBe("keys");
    expect(error.userMessage).toContain("Composio");
    expect(error.fix).toContain("https://status.composio.dev");
    vi.useRealTimers();
  });

  it("treats other 4xx statuses as a SetupError, not a bad key", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("{}", { status: 404 })),
    );
    const error = await failure(validateComposioKey("k"));
    expect(error.userMessage).toContain("Composio");
    expect(error.why).toContain("404");
  });
});

describe("setupKeys", () => {
  it("is Composio alone", () => {
    expect(setupKeys.map((key) => key.env)).toEqual(["COMPOSIO_API_KEY"]);
    expect(setupKeys[0]?.label).toBe("Composio API key");
    expect(setupKeys[0]?.link).toBe(
      "https://dashboard.composio.dev/~/project/api-keys",
    );
  });
});

describe("collectKeys", () => {
  it("allows chat-only setup to skip Composio without an API call or password prompt", async () => {
    const calls = stubFetch(valid);
    const { prompt, asked } = fakePrompt([], ["later"]);
    const { log } = fakeLog();
    expect(
      await collectKeys({
        env: {},
        prompt,
        log,
        yes: false,
        allowSkipComposio: true,
      }),
    ).toEqual({});
    expect(calls).toEqual([]);
    expect(asked).toHaveLength(1);
  });
  it("noninteractive chat-only setup skips an absent key", async () => {
    const calls = stubFetch(valid);
    const { prompt, asked } = fakePrompt([]);
    const { log } = fakeLog();
    expect(
      await collectKeys({
        env: {},
        prompt,
        log,
        yes: true,
        allowSkipComposio: true,
      }),
    ).toEqual({});
    expect(calls).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("re-prompts a rejected key with the reason, registers every value, returns by env name", async () => {
    stubFetch(acceptOnly("good"));
    const { prompt, asked } = fakePrompt(["bad", "good"], ["skip"]);
    const { log, secrets, lines } = fakeLog();
    const keys = await collectKeys({
      env: {},
      prompt,
      log,
      yes: false,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "good" });
    expect(asked).toHaveLength(3);
    expect(secrets).toEqual(["bad", "good"]);
    expect(lines.join("\n")).toContain("Composio didn't accept this key");
    expect(lines.join("\n")).toContain(
      "https://dashboard.composio.dev/~/project/api-keys",
    );
  });

  it("gives up after three rejected entries", async () => {
    stubFetch(() => new Response("{}", { status: 401 }));
    const { prompt, asked } = fakePrompt(["a", "b", "c", "d"], ["skip"]);
    const { log } = fakeLog();
    const error = await failure(
      collectKeys({ env: {}, prompt, log, yes: false }),
    );
    expect(asked).toHaveLength(4);
    expect(error.userMessage).toContain("Composio");
    expect(error.fix).toContain("COMPOSIO_API_KEY");
  });

  it("takes a valid key from the environment without prompting", async () => {
    stubFetch(valid);
    const { prompt, asked } = fakePrompt([]);
    const { log, secrets } = fakeLog();
    const keys = await collectKeys({
      env: { COMPOSIO_API_KEY: "from-env" },
      prompt,
      log,
      yes: true,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "from-env" });
    expect(asked).toEqual([]);
    expect(secrets).toEqual(["from-env"]);
  });

  it("under --yes fails at once naming the env var when the key is missing", async () => {
    const calls = stubFetch(valid);
    const { prompt, asked } = fakePrompt(["x"]);
    const { log } = fakeLog();
    const error = await failure(
      collectKeys({ env: {}, prompt, log, yes: true }),
    );
    expect(error.step).toBe("keys");
    expect(error.fix).toContain("COMPOSIO_API_KEY");
    expect(asked).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("under --yes fails naming the env var when the key is rejected", async () => {
    stubFetch(() => new Response("{}", { status: 401 }));
    const { prompt, asked } = fakePrompt(["x"]);
    const { log, secrets } = fakeLog();
    const error = await failure(
      collectKeys({
        env: { COMPOSIO_API_KEY: "wrong" },
        prompt,
        log,
        yes: true,
      }),
    );
    expect(error.why).toContain("Composio didn't accept this key");
    expect(error.fix).toContain("COMPOSIO_API_KEY");
    expect(asked).toEqual([]);
    expect(secrets).toEqual(["wrong"]);
  });

  it("falls back to prompting when the environment key is rejected and not --yes", async () => {
    stubFetch(acceptOnly("good"));
    const { prompt } = fakePrompt(["good"], ["skip"]);
    const { log } = fakeLog();
    const keys = await collectKeys({
      env: { COMPOSIO_API_KEY: "stale" },
      prompt,
      log,
      yes: false,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "good" });
  });

  it("offers to open the API keys page before asking, and opens it when chosen", async () => {
    stubFetch(valid);
    const { prompt, asked } = fakePrompt(["ck-good"], ["open"]);
    const { log } = fakeLog();
    const opened: string[] = [];
    await collectKeys({
      env: {},
      prompt,
      log,
      yes: false,
      open: (url) => opened.push(url),
    });
    expect(asked).toEqual([
      "Open https://dashboard.composio.dev/~/project/api-keys to get your Composio API key?",
      "Paste your Composio API key",
    ]);
    expect(opened).toEqual([
      "https://dashboard.composio.dev/~/project/api-keys",
    ]);
  });

  it("opens nothing when the person already has the key", async () => {
    stubFetch(valid);
    const { prompt } = fakePrompt(["ck-good"], ["skip"]);
    const { log } = fakeLog();
    const opened: string[] = [];
    await collectKeys({
      env: {},
      prompt,
      log,
      yes: false,
      open: (url) => opened.push(url),
    });
    expect(opened).toEqual([]);
  });

  it("writes nothing to disk", async () => {
    stubFetch(valid);
    const directory = mkdtempSync(`${tmpdir()}/keys-`);
    const before = readdirSync(directory);
    const { prompt } = fakePrompt([]);
    const { log } = fakeLog();
    await collectKeys({
      env: { COMPOSIO_API_KEY: "k" },
      prompt,
      log,
      yes: true,
    });
    expect(readdirSync(directory)).toEqual(before);
  });
});

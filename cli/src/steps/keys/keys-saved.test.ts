import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeLog, fakePrompt, json } from "../github/github-test-helpers.ts";
import { collectKeys } from "./keys.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(handler: (apiKey: string | null) => Response) {
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
    Promise.resolve(handler(new Headers(init.headers).get("x-api-key"))),
  );
}
const valid = () => json({ items: [] });
const acceptOnly = (good: string) => (apiKey: string | null) =>
  apiKey === good ? json({ items: [] }) : new Response("{}", { status: 401 });

describe("collectKeys with keys already saved on the Vercel project", () => {
  it("reuses a key already saved on the Vercel project without asking", async () => {
    stubFetch(acceptOnly("saved-good"));
    const { prompt, asked } = fakePrompt([]);
    const { log, secrets, lines } = fakeLog();
    const keys = await collectKeys({
      env: {},
      saved: { COMPOSIO_API_KEY: "saved-good" },
      prompt,
      log,
      yes: false,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "saved-good" });
    expect(asked).toEqual([]);
    expect(secrets).toContain("saved-good");
    expect(lines).toContain("✓ Composio API key: already saved");
  });

  it("reuses a saved key under --yes when the environment has none", async () => {
    stubFetch(acceptOnly("saved-good"));
    const { prompt } = fakePrompt([]);
    const { log } = fakeLog();
    const keys = await collectKeys({
      env: {},
      saved: { COMPOSIO_API_KEY: "saved-good" },
      prompt,
      log,
      yes: true,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "saved-good" });
  });

  it("asks again, saying so, when the saved key is no longer accepted", async () => {
    stubFetch(acceptOnly("good"));
    const { prompt, asked } = fakePrompt(["good"], ["skip"]);
    const { log, lines } = fakeLog();
    const keys = await collectKeys({
      env: {},
      saved: { COMPOSIO_API_KEY: "revoked" },
      prompt,
      log,
      yes: false,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "good" });
    expect(asked).toContain("Paste your Composio API key");
    expect(lines.join("\n")).toContain(
      "The Composio API key saved on the Vercel project wasn't accepted",
    );
  });

  it("lets a valid key in the environment win over the saved one", async () => {
    stubFetch(valid);
    const { prompt, asked } = fakePrompt([]);
    const { log } = fakeLog();
    const keys = await collectKeys({
      env: { COMPOSIO_API_KEY: "from-env" },
      saved: { COMPOSIO_API_KEY: "saved" },
      prompt,
      log,
      yes: false,
    });
    expect(keys).toEqual({ COMPOSIO_API_KEY: "from-env" });
    expect(asked).toEqual([]);
  });
});

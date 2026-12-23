import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { SetupError } from "../errors.ts";
import { HttpStatusError } from "./errors.ts";
import { request } from "./request.ts";

vi.mock("../clis/machine.ts", async () => ({
  realMachine: (
    await import("../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

const schema = z.object({ ok: z.boolean() });
// Composio is called over fetch; GitHub and Vercel go through their CLIs (send-through-cli.test.ts).
const call = () =>
  request("composio", {
    method: "GET",
    path: "/x",
    schema,
    step: "keys",
  });
const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("names the slow service and its status page after four timeouts", async () => {
  const fetchMock = vi.fn(() =>
    Promise.reject(new DOMException("timed out", "TimeoutError")),
  );
  vi.stubGlobal("fetch", fetchMock);
  const outcome = call().catch((e: Error) => e);
  await vi.runAllTimersAsync();
  const error = await outcome;
  if (!(error instanceof SetupError)) throw error;
  expect(error.why).toContain("Composio didn't answer in 15 seconds");
  expect(error.fix).toContain("https://status.composio.dev");
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it("retries a 503 and returns the following 200", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response("down", { status: 503 }))
    .mockResolvedValueOnce(json({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  const outcome = call();
  await vi.runAllTimersAsync();
  expect(await outcome).toEqual({ ok: true });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("throws HttpStatusError on a 404 without retrying", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response("nope", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
  const error = await call().catch((e: Error) => e);
  if (!(error instanceof HttpStatusError)) throw error;
  expect(error.status).toBe(404);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("keeps the token and response body out of user-facing copy", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("body-secret", { status: 500 })),
  );
  const outcome = call().catch((e: Error) => e);
  await vi.runAllTimersAsync();
  const error = await outcome;
  if (!(error instanceof SetupError)) throw error;
  const copy = [error.userMessage, error.why, error.fix].join(" ");
  expect(copy).not.toContain("secret-token");
  expect(copy).not.toContain("body-secret");
});

it("waits 500, 1000 and 2000 ms between its four attempts", async () => {
  const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  const outcome = call().catch((e: Error) => e);
  await vi.advanceTimersByTimeAsync(499);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(999);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1999);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(await outcome).toBeInstanceOf(SetupError);
});

it("makes only the attempts asked for", async () => {
  const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  const error = await request("vercel", {
    method: "GET",
    path: "/x",
    schema,
    step: "vercel",
    attempts: 1,
  }).catch((e: Error) => e);
  expect(error).toBeInstanceOf(SetupError);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("turns a timeout while reading the body into the usual SetupError", async () => {
  const fetchMock = vi.fn(async () => {
    const response = new Response("x");
    Object.defineProperty(response, "text", {
      value: () =>
        Promise.reject(new DOMException("timed out", "TimeoutError")),
    });
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  const outcome = call().catch((e: Error) => e);
  await vi.runAllTimersAsync();
  const error = await outcome;
  if (!(error instanceof SetupError)) throw error;
  expect(error.why).toContain("didn't answer in 15 seconds");
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it("returns the raw bytes of a download when responseType is bytes", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))),
  );
  const bytes = await request("github", {
    method: "GET",
    path: "/x",
    schema: z.instanceof(Uint8Array),
    step: "download",
    responseType: "bytes",
  });
  expect([...bytes]).toEqual([1, 2, 3]);
});

it("hands the headers of the successful response to onHeaders", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          headers: { "x-oauth-scopes": "repo" },
        }),
      ),
    ),
  );
  const seen: (string | null)[] = [];
  await request("github", {
    method: "GET",
    path: "/user",
    schema,
    step: "github",
    onHeaders: (headers) => seen.push(headers.get("x-oauth-scopes")),
  });
  expect(seen).toEqual(["repo"]);
});

it("sends custom headers and names Composio and its status page when it keeps failing", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return Promise.resolve(new Response("down", { status: 502 }));
  });
  const outcome = request("composio", {
    method: "GET",
    path: "/api/v3/toolkits?limit=1",
    headers: { "x-api-key": "k" },
    schema,
    step: "keys",
  }).catch((e: Error) => e);
  await vi.runAllTimersAsync();
  const error = await outcome;
  if (!(error instanceof SetupError)) throw error;
  expect(error.userMessage).toBe("Could not reach Composio");
  expect(error.fix).toContain("https://status.composio.dev");
  expect(seen[0]?.url).toBe(
    "https://backend.composio.dev/api/v3/toolkits?limit=1",
  );
  expect(new Headers(seen[0]?.init.headers).get("x-api-key")).toBe("k");
});

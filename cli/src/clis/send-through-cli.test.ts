import { describe, expect, it } from "vitest";
import { HttpStatusError } from "../http/errors.ts";
import {
  result,
  scriptedMachine,
  type MachineCall,
} from "./cli-test-helpers.ts";
import { sendThroughCli } from "./send-through-cli.ts";

const answering = (
  answer: (call: MachineCall) => ReturnType<typeof result> | undefined,
) =>
  scriptedMachine({
    platform: "darwin",
    answer: (call) => (call.args[0] === "--version" ? result(0) : answer(call)),
  });

describe("sendThroughCli to GitHub", () => {
  it("calls gh api with the method, headers and a JSON body on stdin", async () => {
    const m = answering(() =>
      result(0, 'HTTP/2.0 201 Created\r\nLocation: x\r\n\r\n{"id":1}'),
    );
    const outcome = await sendThroughCli(
      "github",
      {
        method: "POST",
        path: "/user/repos",
        headers: { "X-Test": "1" },
        body: { name: "bot" },
      },
      30_000,
      m,
    );
    expect(outcome).toMatchObject({ kind: "ok", body: '{"id":1}' });
    const call = m.calls.at(-1);
    expect(call?.command).toBe("gh");
    expect(call?.args).toEqual([
      "api",
      "-i",
      "--method",
      "POST",
      "/user/repos",
      "-H",
      "Accept: application/json",
      "-H",
      "X-Test: 1",
      "--input",
      "-",
    ]);
    expect(call?.options.stdin).toBe('{"name":"bot"}');
    expect(call?.options.timeoutMs).toBe(30_000);
  });

  it("returns a download's bytes untouched", async () => {
    const bytes = Buffer.from([0x1f, 0x8b, 0x00, 0xff]);
    const m = answering(() => ({
      code: 0,
      stdout: Buffer.concat([Buffer.from("HTTP/2.0 200 OK\r\n\r\n"), bytes]),
      stderr: "",
    }));
    const outcome = await sendThroughCli(
      "github",
      { method: "GET", path: "/t", responseType: "bytes" },
      1000,
      m,
    );
    if (outcome.kind !== "ok" || typeof outcome.body === "string")
      return expect.unreachable("expected bytes");
    expect(Buffer.from(outcome.body).equals(bytes)).toBe(true);
  });

  it("turns a 404 into an HttpStatusError with GitHub's body", async () => {
    const m = answering(() =>
      result(
        1,
        'HTTP/2.0 404 Not Found\r\n\r\n{"message":"Not Found"}',
        "gh: Not Found (HTTP 404)",
      ),
    );
    const outcome = await sendThroughCli(
      "github",
      { method: "GET", path: "/repos/a/b" },
      1000,
      m,
    );
    if (
      outcome.kind !== "failed" ||
      !(outcome.cause instanceof HttpStatusError)
    )
      return expect.unreachable("expected a status error");
    expect(outcome.cause.status).toBe(404);
    expect(outcome.cause.body).toContain("Not Found");
    expect(outcome.retryable).toBe(false);
  });

  it("fails without retrying when gh can't be found", async () => {
    const m = scriptedMachine({ platform: "linux", answer: () => undefined });
    const outcome = await sendThroughCli(
      "github",
      { method: "GET", path: "/user" },
      1000,
      m,
    );
    expect(outcome).toMatchObject({ kind: "failed", retryable: false });
  });
});

describe("sendThroughCli to Vercel", () => {
  it("runs vercel api through Node with raw output and no prompts", async () => {
    const m = answering(() =>
      result(0, 'HTTP 200 OK\ncontent-type: application/json\n\n{"id":"prj"}'),
    );
    const outcome = await sendThroughCli(
      "vercel",
      { method: "PATCH", path: "/v9/projects/p?teamId=t", body: { a: 1 } },
      1000,
      m,
    );
    expect(outcome).toMatchObject({ kind: "ok", body: '{"id":"prj"}' });
    const call = m.calls.at(-1);
    expect(call?.command).toBe(process.execPath);
    expect(call?.args.slice(1)).toEqual([
      "api",
      "/v9/projects/p?teamId=t",
      "-X",
      "PATCH",
      "-i",
      "--raw",
      "--non-interactive",
      "--input",
      "-",
    ]);
  });

  it("confirms a DELETE only when the caller says so", async () => {
    const m = answering(() => result(0, "HTTP 204 No Content\n\n"));
    await sendThroughCli("vercel", { method: "DELETE", path: "/a" }, 1000, m);
    await sendThroughCli(
      "vercel",
      { method: "DELETE", path: "/a", confirmedDelete: true },
      1000,
      m,
    );
    const flagged = m.calls.filter((c) =>
      c.args.includes("--dangerously-skip-permissions"),
    );
    expect(flagged).toHaveLength(1);
  });

  it("reads the status and message from the Vercel CLI's error line", async () => {
    const m = answering(() =>
      result(
        1,
        "",
        "Error: To link a GitHub repository, install the GitHub app. (400)\n",
      ),
    );
    const outcome = await sendThroughCli(
      "vercel",
      { method: "POST", path: "/v11/projects" },
      1000,
      m,
    );
    if (
      outcome.kind !== "failed" ||
      !(outcome.cause instanceof HttpStatusError)
    )
      return expect.unreachable("expected a status error");
    expect(outcome.cause.status).toBe(400);
    expect(outcome.cause.body).toBe(
      "To link a GitHub repository, install the GitHub app.",
    );
  });

  it("retries a 5xx and a 429", async () => {
    for (const status of [503, 429]) {
      const m = answering(() => result(1, "", `Error: busy (${status})`));
      expect(
        await sendThroughCli("vercel", { method: "GET", path: "/x" }, 1000, m),
      ).toMatchObject({ retryable: true });
    }
  });

  it("retries output it can't read, as a network failure", async () => {
    const m = answering(() =>
      result(1, "", "Error: getaddrinfo ENOTFOUND api.vercel.com"),
    );
    expect(
      await sendThroughCli("vercel", { method: "GET", path: "/x" }, 1000, m),
    ).toMatchObject({
      kind: "failed",
      retryable: true,
    });
  });

  it("reports a timeout as one", async () => {
    const m = answering(() => result(124, "", "timed out after 1000 ms"));
    expect(
      await sendThroughCli("vercel", { method: "GET", path: "/x" }, 1000, m),
    ).toMatchObject({ timedOut: true });
  });
});

import { describe, expect, it } from "vitest";
import { redactSecrets } from "~/server/_utils/redact-secrets";

describe("redactSecrets", () => {
  it.each([
    "provider exploded: key sk-secret",
    "Authorization: Bearer abc.def-ghi",
    "user key uak_1234abcd",
    "consumer key ck_live_99",
    "connect postgres://user:hunter2@db.example.com:5432/app",
    "token 0123456789abcdef0123456789abcdef01",
    "token FAKE0token0FAKE0token0FAKE0token0FAKE",
  ])("hides the secret in %s", (text) => {
    const redacted = redactSecrets(text);
    expect(redacted).toContain("[redacted]");
    for (const secret of [
      "sk-secret",
      "abc.def-ghi",
      "uak_1234abcd",
      "ck_live_99",
      "hunter2",
      "0123456789abcdef0123456789abcdef01",
      "FAKE0token0FAKE0token0FAKE0token0FAKE",
    ])
      expect(redacted).not.toContain(secret);
  });

  it.each([
    [
      "live view https://viewer.example.com/vnc.html?autoconnect=true&password=FAKE-password",
      "FAKE-password",
    ],
    [
      "debug https://debugger.example.com/inspector.html?wss=connect.example.com/debug/0000fake0000fake/devtools/page/FAKE0000PAGE",
      "0000fake0000fake",
    ],
    [
      "page https://connect.example.com/debug/session/FAKE0000SESSION/devtools",
      "FAKE0000SESSION",
    ],
    [
      "connect https://connect.composio.dev/link/lk_FAKE0000link",
      "FAKE0000link",
    ],
    [
      "callback https://example.com/callback?code=FAKE-code&state=ok",
      "FAKE-code",
    ],
    ["callback https://example.com/done?access_token=abc", "access_token=abc"],
  ])("hides the secret in the URL %s", (text, secret) => {
    const redacted = redactSecrets(text);
    expect(redacted).toContain("[redacted]");
    expect(redacted).not.toContain(secret);
  });

  it("keeps a URL's host and harmless query values", () => {
    expect(
      redactSecrets("https://viewer.example.com/vnc.html?autoconnect=true"),
    ).toBe("https://viewer.example.com/vnc.html?autoconnect=true");
  });

  it.each([
    ["letters", "z".repeat(50_000)],
    ["dotted words", "z.".repeat(25_000)],
    ["repeated query keys", `?${"key".repeat(15_000)}`],
  ])("runs in linear time on a long run of %s", (_name, text) => {
    const started = performance.now();
    expect(redactSecrets(text)).toBe(text);
    expect(performance.now() - started).toBeLessThan(100);
  });

  it("hides a long token whose only digit comes at the end", () => {
    const token = `${"x".repeat(40)}7`;
    expect(redactSecrets(`token ${token} end`)).toBe("token [redacted] end");
  });

  it("leaves ordinary text and stack paths alone", () => {
    const text =
      "Error: boom\n    at run (/Users/someone/GitHub/botstack/node_modules/ai/dist/index.js:12:3)";
    expect(redactSecrets(text)).toBe(text);
  });
});

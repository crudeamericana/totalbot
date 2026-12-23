import { describe, expect, it } from "vitest";
import { redact } from "./redact.ts";

describe("redact", () => {
  it("replaces every occurrence of a registered secret", () => {
    expect(redact("token sk-123 and sk-123", ["sk-123"])).toBe(
      "token [redacted] and [redacted]",
    );
  });

  it("ignores empty secrets", () => {
    expect(redact("plain text", [""])).toBe("plain text");
  });

  it("redacts the longer secret first when one contains another", () => {
    expect(redact("abc and abcdef", ["abc", "abcdef"])).toBe(
      "[redacted] and [redacted]",
    );
  });

  it.each([
    ["GitHub token", "ghp_FAKE0000000000000000"],
    ["GitHub OAuth token", "gho_FAKE0000000000000000"],
    ["GitHub server token", "ghs_FAKE0000000000000000"],
    ["GitHub fine-grained token", "github_pat_FAKE_0000000000"],
    ["Composio user key", "uak_FAKE-0000_example"],
    ["Vercel token", "vcp_FAKE0000000000"],
  ])("redacts a %s by pattern", (_name, token) => {
    expect(redact(`Authorization: Bearer ${token} end`, [])).toBe(
      "Authorization: Bearer [redacted] end",
    );
  });

  it("keeps the host of a Postgres URL and drops the credentials", () => {
    expect(redact("db postgres://user:pass@db.example.com/db?x=1", [])).toBe(
      "db postgres://[redacted]@db.example.com/db?x=1",
    );
    expect(redact("postgresql://u:p@h:5432/d", [])).toBe(
      "postgresql://[redacted]@h:5432/d",
    );
  });

  it("drops the credentials of a Redis URL and keeps the host", () => {
    expect(redact("r rediss://default:pw@redis.example.com:6379", [])).toBe(
      "r rediss://[redacted]@redis.example.com:6379",
    );
  });

  it("redacts a password query parameter", () => {
    expect(redact("https://x.test/a?user=1&password=hunter2&b=2", [])).toBe(
      "https://x.test/a?user=1&password=[redacted]&b=2",
    );
    expect(redact("https://x.test/a?password=hunter2", [])).toBe(
      "https://x.test/a?password=[redacted]",
    );
  });
});

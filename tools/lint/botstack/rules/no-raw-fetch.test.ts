import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath: string) =>
  lintFixture(code, filePath, "no-raw-fetch");

describe("no-raw-fetch", () => {
  it.each([
    'fetch("/api/bots");',
    "fetch(`/api/bots/${id}`);",
    'fetch("/api/chat", { method: "POST" });',
    'fetch("/trpc/bots.list");',
    'fetch("api/bots");',
    'fetch("./upload");',
    'fetch("../api/bots");',
    "fetch(`${window.location.origin}/api/bots`);",
    "fetch(`${base}/trpc/bots.list`);",
    'window.fetch("/api/bots");',
    'globalThis.fetch("/api/bots");',
  ])("flags `%s` in src/app", async (code) => {
    expect(await lint(code, "src/app/a/_components/x.tsx")).toHaveLength(1);
  });
  it("flags a raw fetch in src/components", async () => {
    expect(
      await lint('fetch("/api/bots");', "src/components/core/x.tsx"),
    ).toHaveLength(1);
  });
  it("allows fetch in src/server", async () => {
    expect(
      await lint('fetch("/api/bots");', "src/server/clients/x.ts"),
    ).toHaveLength(0);
  });
  it.each([
    'fetch("https://example.com/a.png");',
    'fetch("//cdn.example.com/a.js");',
    "fetch(`https://${host}/api/a`);",
    "fetch(`${cdnUrl}/a.png`);",
    'fetch("data:text/plain,hi");',
    "fetch(url);",
    'cache.fetch("/api/bots");',
  ])("allows `%s` in a component", async (code) => {
    expect(await lint(code, "src/components/core/x.tsx")).toHaveLength(0);
  });
});

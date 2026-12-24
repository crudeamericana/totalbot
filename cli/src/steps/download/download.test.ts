import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as filesystem from "node:fs/promises";
import { create } from "tar";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import { SetupError } from "../../errors.ts";
import { saveAnswers } from "../../state/setup-state.ts";
import { download } from "./download.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

const roots: string[] = [];
const tempDir = (prefix: string) => {
  const root = mkdtempSync(join(tmpdir(), prefix));
  roots.push(root);
  return root;
};
afterEach(() => {
  vi.unstubAllGlobals();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function write(root: string, path: string, contents: string) {
  const target = join(root, path);
  mkdirSync(join(target, ".."), { recursive: true });
  writeFileSync(target, contents);
}

async function tarballOf(
  files: Record<string, string>,
): Promise<Uint8Array<ArrayBuffer>> {
  const source = tempDir("botstack-tarball-");
  for (const [path, contents] of Object.entries(files))
    write(source, join("ComposioHQ-botstack-abc123", path), contents);
  const chunks: Buffer[] = [];
  for await (const chunk of create(
    { gzip: true, cwd: source, fs: filesystem },
    ["ComposioHQ-botstack-abc123"],
  ))
    chunks.push(Buffer.from(chunk));
  return new Uint8Array(Buffer.concat(chunks));
}

describe("download from a local checkout", () => {
  it("copies the template but not installs, build output, git history or secrets", async () => {
    const source = tempDir("botstack-source-");
    write(source, "package.json", "{}");
    write(source, "src/app.ts", "export {};");
    write(source, "node_modules/dep/index.js", "x");
    write(source, "src/node_modules/dep/index.js", "x");
    write(source, ".next/cache", "x");
    write(source, ".git/HEAD", "x");
    write(source, ".env", "SECRET=1");
    write(source, ".env.local", "SECRET=1");
    write(source, ".botstack/setup.json", "{}");
    write(source, ".env.example", "SECRET=");
    const dir = tempDir("botstack-dest-");

    await download({ template: source, dir });

    expect(existsSync(join(dir, "package.json"))).toBe(true);
    expect(existsSync(join(dir, "src/app.ts"))).toBe(true);
    expect(existsSync(join(dir, ".env.example"))).toBe(true);
    for (const skipped of [
      "node_modules",
      "src/node_modules",
      ".next",
      ".git",
      ".env",
      ".env.local",
      ".botstack",
    ])
      expect(existsSync(join(dir, skipped))).toBe(false);
  });

  it("keeps the destination setup state and records the step as done", async () => {
    const source = tempDir("botstack-source-");
    write(source, "package.json", "{}");
    const dir = tempDir("botstack-dest-");
    await saveAnswers(dir, publicAnswersFixture);
    const before = readFileSync(join(dir, ".botstack/setup.json"), "utf8");
    write(source, ".botstack/setup.json", "{}");

    await download({ template: source, dir });

    expect(readFileSync(join(dir, ".botstack/setup.json"), "utf8")).toContain(
      '"download"',
    );
    expect(before).not.toContain('"download"');
  });

  it("is a no-op the second time into the same directory", async () => {
    const source = tempDir("botstack-source-");
    write(source, "package.json", "original");
    const dir = tempDir("botstack-dest-");
    await saveAnswers(dir, publicAnswersFixture);

    await download({ template: source, dir });
    writeFileSync(join(dir, "package.json"), "edited after the first run");
    write(source, "added-later.txt", "x");
    await download({ template: source, dir });

    expect(readFileSync(join(dir, "package.json"), "utf8")).toBe(
      "edited after the first run",
    );
    expect(existsSync(join(dir, "added-later.txt"))).toBe(false);
  });
});

describe("download from a git ref", () => {
  it("fetches the tarball for the ref and strips its top-level folder", async () => {
    const tarball = await tarballOf({
      "package.json": '{"name":"botstack"}',
      "src/app.ts": "export {};",
    });
    const fetchMock = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(tarball),
    );
    vi.stubGlobal("fetch", fetchMock);
    const dir = tempDir("botstack-dest-");

    await download({ template: "v1.2.3", dir });

    expect(readFileSync(join(dir, "package.json"), "utf8")).toBe(
      '{"name":"botstack"}',
    );
    expect(existsSync(join(dir, "src/app.ts"))).toBe(true);
    expect(existsSync(join(dir, "ComposioHQ-botstack-abc123"))).toBe(false);
    const [url = "", init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://api.github.com/repos/crudeamericana/totalbot/tarball/v1.2.3",
    );
    expect(new Headers(init?.headers).get("Authorization")).toBeNull();
  });

  it("gives a download SetupError that names the ref and the gh account on a 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Not Found", { status: 404 })),
    );
    const error = await download({
      template: "no-such-ref",
      dir: tempDir("botstack-dest-"),
    }).catch((caught: Error) => caught);
    if (!(error instanceof SetupError)) throw error;
    expect(error.step).toBe("download");
    expect(error.userMessage).toContain("no-such-ref");
    expect(error.fix).toContain("gh auth status");
    expect(error.fix).toContain("ref");
  });
});

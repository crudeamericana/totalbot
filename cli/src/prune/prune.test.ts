import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { check } from "prettier";
import { describe, expect, it } from "vitest";
import {
  everyOption,
  minimal,
  read,
  snapshotTree,
  usePruneFixture,
} from "./_utils/prune-fixture.ts";
import { prune } from "./prune.ts";

const appRoot = join(import.meta.dirname, "..", "..", "..");

const moduleFolders = (root: string, kind: string) =>
  readdirSync(join(root, "src", "modules", kind), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

describe("prune", () => {
  const copyFixture = usePruneFixture();

  it("keeps only selected modules", async () => {
    const root = copyFixture();
    const report = await prune(root, {
      channels: ["telegram"],
      memoryPreset: "hermes",
    });

    expect(moduleFolders(root, "channels")).toEqual(["telegram"]);
    expect(moduleFolders(root, "memory-presets")).toEqual(["hermes"]);
    expect(report.removedModules).toEqual([
      "channels/imessage",
      "channels/slack",
      "memory-presets/openclaw",
    ]);
    expect(existsSync(join(root, "cli"))).toBe(false);
    expect(read(root, "pnpm-workspace.yaml")).toBe(
      "packages:\n  - packages/open-bot-avatar\nallowBuilds:\n  prisma: true\n",
    );
  });

  it("drops the fixtures ignore from knip.jsonc with cli/, so knip has nothing to hint about", async () => {
    const root = copyFixture();
    await prune(root, minimal);

    expect(read(root, "knip.jsonc")).toBe(
      '{\n  "workspaces": { ".": { "entry": ["src/modules/*/index.ts"] } },\n}\n',
    );
  });

  it("rewrites registries", async () => {
    const root = copyFixture();
    await prune(root, {
      channels: ["telegram", "slack"],
      memoryPreset: "hermes",
    });

    expect(read(root, "src/modules/channels/index.ts")).toBe(
      [
        `import "server-only";`,
        `import type { ChannelModule } from "~/modules/channels/types";`,
        `import { slackChannel } from "~/modules/channels/slack/channel";`,
        `import { telegramChannel } from "~/modules/channels/telegram/channel";`,
        ``,
        `export const channelModules: readonly ChannelModule[] = [`,
        `  slackChannel,`,
        `  telegramChannel,`,
        `];`,
        ``,
      ].join("\n"),
    );
    expect(read(root, "src/modules/memory-presets/index.ts")).toContain(
      "= [\n  hermesPreset,\n];",
    );
    for (const kind of ["channels", "memory-presets"]) {
      expect(
        existsSync(join(root, "src/modules", kind, "index.template.ts")),
      ).toBe(true);
    }
  });

  it("writes Prettier-clean files for the smallest and largest selections", async () => {
    const root = copyFixture();
    const largest = copyFixture();
    await prune(root, minimal);
    await prune(largest, everyOption);

    for (const pruned of [root, largest]) {
      for (const path of [
        "src/modules/channels/index.ts",
        "src/modules/memory-presets/index.ts",
        "src/server/api/root.ts",
        "package.json",
        "knip.jsonc",
      ]) {
        expect(await check(read(pruned, path), { filepath: path }), path).toBe(
          true,
        );
      }
    }
  });

  it("removes the pruned module's env vars and packages", async () => {
    const root = copyFixture();
    const report = await prune(root, {
      ...everyOption,
      channels: ["imessage"],
    });

    expect(read(root, ".env.example")).not.toContain("SLACK_BOT_TOKEN");
    expect(read(root, ".env.example")).not.toContain("@module slack");
    expect(read(root, ".env.example")).not.toContain("TELEGRAM_BOT_TOKEN");
    expect(read(root, ".env.example")).not.toContain("@module telegram");
    expect(read(root, ".env.example")).toContain("BOTSTACK_DEFAULT_MODEL=");
    expect(read(root, "package.json")).not.toContain("@chat-adapter/slack");
    expect(read(root, "package.json")).not.toContain("@chat-adapter/telegram");
    expect(JSON.parse(read(root, "package.json"))).toMatchObject({
      dependencies: { next: "16.5.1", zod: "4.6.7" },
      optionalDependencies: {},
    });
    expect(report.removedEnv).toEqual([
      "SLACK_BOT_TOKEN",
      "SLACK_SIGNING_SECRET",
      "TELEGRAM_BOT_TOKEN",
    ]);
    expect(report.removedPackages).toEqual([
      "@chat-adapter/slack",
      "@chat-adapter/telegram",
      "chat",
    ]);
  });

  it("removes an empty @module block, and needs no block for a module without env", async () => {
    const root = copyFixture();
    const source = read(root, ".env.example");
    writeFileSync(
      join(root, ".env.example"),
      `${source.trimEnd()}\n# @module imessage\n# @end imessage\n`,
    );

    const report = await prune(root, {
      channels: ["slack", "telegram"],
      memoryPreset: "hermes",
    });

    expect(read(root, ".env.example")).not.toContain("imessage");
    expect(read(root, ".env.example")).toContain("SLACK_BOT_TOKEN=");
    expect(report.removedModules).toEqual([
      "channels/imessage",
      "memory-presets/openclaw",
    ]);
    expect(report.removedEnv).toEqual([]);
  });

  it("keeps packages still used by a kept module", async () => {
    const root = copyFixture();
    const report = await prune(root, {
      ...everyOption,
      channels: ["telegram"],
    });

    const dependencies = Object.keys(
      JSON.parse(read(root, "package.json")).dependencies,
    );
    expect(dependencies).toContain("chat");
    expect(dependencies).toContain("@chat-adapter/telegram");
    expect(dependencies).not.toContain("@chat-adapter/slack");
    expect(report.removedPackages).toEqual(["@chat-adapter/slack"]);
    expect(report.removedEnv).toEqual([
      "SLACK_BOT_TOKEN",
      "SLACK_SIGNING_SECRET",
    ]);
  });

  it("is idempotent", async () => {
    const root = copyFixture();
    await prune(root, minimal);
    const afterFirst = snapshotTree(root);

    const report = await prune(root, minimal);

    expect(snapshotTree(root)).toEqual(afterFirst);
    expect(report).toEqual({
      removedModules: [],
      removedPackages: [],
      removedEnv: [],
    });
  });

  it("leaves no cli reference in root configs and preserves the workflow-free Totalbot template", async () => {
    const root = copyFixture();
    const copied = [
      "knip.jsonc",
      "vitest.config.ts",
      ".oxlintrc.json",
    ];
    for (const file of copied) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      cpSync(join(appRoot, file), join(root, file));
    }

    await prune(root, everyOption);

    expect(existsSync(join(root, ".github/workflows/prune-matrix.yml"))).toBe(
      false,
    );
    expect(existsSync(join(root, ".github/workflows/ci.yml"))).toBe(false);
    for (const file of copied) {
      expect(read(root, file), file).not.toMatch(/\bcli\b/);
    }
    expect(
      await check(read(root, "knip.jsonc"), { filepath: "knip.jsonc" }),
    ).toBe(true);
  });
});

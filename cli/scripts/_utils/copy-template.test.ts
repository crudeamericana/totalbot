import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { copyTemplate } from "./copy-template.ts";

const createdFolders: string[] = [];

afterEach(() => {
  for (const folder of createdFolders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

const repoWith = (paths: readonly string[]) => {
  const root = mkdtempSync(join(tmpdir(), "botstack-copy-source-"));
  createdFolders.push(root);
  for (const path of paths) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), "");
  }
  return root;
};

const filesIn = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .replaceAll("\\", "/"),
    )
    .sort();

describe("copyTemplate", () => {
  it("skips build output at the template root only, and installs and secrets anywhere", () => {
    const source = repoWith([
      ".env",
      ".env.example",
      ".git/HEAD",
      ".next/build-manifest.json",
      "next-env.d.ts",
      "node_modules/zod/index.js",
      "cli/node_modules/zod/index.js",
      "src/generated/prisma/client.ts",
      "tsconfig.tsbuildinfo",
      "src/app/generated/page.tsx",
      "src/modules/channels/slack/.next/kept.txt",
      "src/modules/channels/slack/next-env.d.ts",
      "cli/tsconfig.tsbuildinfo",
      "package.json",
    ]);

    const copy = copyTemplate(source);
    createdFolders.push(copy);

    expect(filesIn(copy)).toEqual([
      ".env.example",
      "cli/tsconfig.tsbuildinfo",
      "package.json",
      "src/app/generated/page.tsx",
      "src/modules/channels/slack/.next/kept.txt",
      "src/modules/channels/slack/next-env.d.ts",
    ]);
  });
});

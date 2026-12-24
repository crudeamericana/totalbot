import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { botstackIssuesUrl, SetupError } from "../errors.ts";
import {
  cannotLockFolders,
  isRoot,
  minimal,
  read,
  snapshotTree,
  usePruneFixture,
} from "./_utils/prune-fixture.ts";
import { prune } from "./prune.ts";

const pruneError = (root: string, selection = minimal) =>
  prune(root, selection).catch((caught: Error) => caught);

const templateBugFix = `This is a bug in the Totalbot template. Report it at ${botstackIssuesUrl}`;

describe("prune errors", () => {
  const copyFixture = usePruneFixture();

  it("fails with a SetupError naming the folder when the template is incomplete", async () => {
    const root = copyFixture();
    rmSync(join(root, "src/modules/channels/index.template.ts"));
    const before = snapshotTree(root);

    const error = await pruneError(root);

    expect(error).toBeInstanceOf(SetupError);
    expect(error).toMatchObject({
      name: "SetupError",
      step: "prune",
      userMessage: "Couldn't remove the options you didn't pick.",
      why: "The downloaded template is incomplete: src/modules/channels/index.template.ts is missing.",
      fix: `Delete the folder ${root} so the template is downloaded again.`,
    });
    expect(snapshotTree(root)).toEqual(before);
  });

  it("names the module when its module.json is missing", async () => {
    const root = copyFixture();
    rmSync(join(root, "src/modules/channels/slack/module.json"));

    expect(await pruneError(root)).toMatchObject({
      why: "The downloaded template is incomplete: src/modules/channels/slack/module.json is missing.",
    });
  });

  it("reports a module.json that doesn't match its folder as a template bug", async () => {
    const root = copyFixture();
    const manifestPath = join(root, "src/modules/channels/slack/module.json");
    writeFileSync(
      manifestPath,
      readFileSync(manifestPath, "utf8").replace('"slack"', '"slack-app"'),
    );

    expect(await pruneError(root)).toMatchObject({
      why: "The Totalbot template is broken: src/modules/channels/slack/module.json does not match its folder.",
      fix: templateBugFix,
    });
  });

  it("treats a package.json that isn't valid JSON as a partial download", async () => {
    const root = copyFixture();
    const packagePath = join(root, "package.json");
    const source = readFileSync(packagePath, "utf8");
    writeFileSync(packagePath, source.slice(0, source.length / 2));
    const before = snapshotTree(root);

    expect(await pruneError(root)).toMatchObject({
      step: "prune",
      userMessage: "Couldn't remove the options you didn't pick.",
      why: "package.json in the downloaded template isn't valid JSON, so the download may have stopped part-way.",
      fix: `Delete the folder ${root} so the template is downloaded again.`,
    });
    expect(snapshotTree(root)).toEqual(before);
  });

  it("reports an .env.example block with no end marker as a template bug", async () => {
    const root = copyFixture();
    const envPath = join(root, ".env.example");
    writeFileSync(
      envPath,
      readFileSync(envPath, "utf8").replace("# @end telegram\n", ""),
    );

    const error = await pruneError(root);

    expect(error).toMatchObject({ fix: templateBugFix });
    expect(error instanceof SetupError && error.why).toContain(
      "# @end telegram",
    );
  });

  it("reports a knip.jsonc block with no end marker as a template bug, in its own comment syntax", async () => {
    const root = copyFixture();
    const knipPath = join(root, "knip.jsonc");
    writeFileSync(
      knipPath,
      readFileSync(knipPath, "utf8").replace("  // @end cli\n", ""),
    );

    const error = await pruneError(root);

    expect(error).toMatchObject({ fix: templateBugFix });
    expect(error instanceof SetupError && error.why).toContain(
      'knip.jsonc has "// @module cli" with no "// @end cli"',
    );
  });

  it("rejects a channel picked twice with a SetupError", async () => {
    const root = copyFixture();
    const before = snapshotTree(root);

    const error = await pruneError(root, {
      ...minimal,
      channels: ["slack", "slack"],
    });

    expect(error).toBeInstanceOf(SetupError);
    expect(error).toMatchObject({
      step: "prune",
      why: "The options handed to this step aren't valid, for example a channel picked twice.",
      fix: `This is a bug in create-botstack. Report it at ${botstackIssuesUrl}`,
    });
    expect(snapshotTree(root)).toEqual(before);
  });

  it.skipIf(cannotLockFolders)(
    "fails with a SetupError naming the folder when files can't be changed",
    async () => {
      const root = copyFixture();
      chmodSync(root, 0o555);

      expect(await pruneError(root)).toMatchObject({
        step: "prune",
        why: `You don't have permission to change ${join(root, "package.json")}.`,
        fix: `Make sure your user can read and write ${root}.`,
      });
    },
  );

  it.skipIf(cannotLockFolders)(
    "keeps a $ in the folder name intact",
    async () => {
      const root = copyFixture("botstack-$&-$1-");
      chmodSync(root, 0o555);

      expect(await pruneError(root)).toMatchObject({
        fix: `Make sure your user can read and write ${root}.`,
      });
      expect(root).toContain("$&-$1");
    },
  );

  it.skipIf(isRoot)(
    "finishes on a rerun after a failure part-way through",
    async () => {
      const root = copyFixture();
      const clean = copyFixture();
      chmodSync(join(root, "src/modules/channels"), 0o555);
      await pruneError(root);
      chmodSync(join(root, "src/modules/channels"), 0o755);

      await prune(root, minimal);
      await prune(clean, minimal);

      expect(snapshotTree(root)).toEqual(snapshotTree(clean));
      expect(read(root, "package.json")).not.toContain("@chat-adapter/slack");
    },
  );
});

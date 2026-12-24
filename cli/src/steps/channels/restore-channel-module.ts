import { cpSync, existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Machine } from "../../clis/machine.ts";
import { SetupError } from "../../errors.ts";
import { moduleManifestSchema } from "../../prune/module-manifest.ts";
import { packageJsonSchema } from "../../prune/_utils/remove-packages.ts";
import type { ChannelId } from "../../prune/selection.ts";
import type { StepLog } from "../../setup-context.ts";
import { fetchTemplate } from "../download/_utils/fetch-template.ts";
import { runGit } from "../github/_utils/run-git.ts";
import { addPackages } from "./_utils/add-packages.ts";
import { channelInPlace } from "./_utils/channel-in-place.ts";
import { channelLabel } from "./_utils/channel-label.ts";
import { commitAndPush } from "./_utils/commit-and-push.ts";
import { dirtyPaths } from "./_utils/dirty-paths.ts";
import { folderMatches } from "./_utils/folder-matches.ts";
import { undoWrites } from "./_utils/undo-writes.ts";
import { planRegistry } from "./_utils/plan-registry.ts";
import { requireDeployBranch } from "./_utils/require-deploy-branch.ts";

const channelsFolder = "src/modules/channels";

/**
 * Restores a newly ticked channel's folder, list entry and packages from the bot's template version as one pushed commit.
 * Returns `already` for a matching folder and `edited` for a changed one (left alone); commits only what it wrote.
 * A channel already committed, listed, installed and pushed returns `already` with no download and no git write.
 */
export async function restoreChannelModule(input: {
  dir: string;
  channel: ChannelId;
  templateRef: string;
  machine: Machine;
  /** The command that runs the GitHub CLI. */
  gh: string;
  log: StepLog;
}): Promise<"restored" | "already" | "edited"> {
  const { dir, channel, templateRef, machine, gh, log } = input;
  const label = channelLabel[channel];
  if (await channelInPlace({ dir, channel })) return "already";
  await requireDeployBranch(dir);
  const template = mkdtempSync(join(tmpdir(), "botstack-restore-"));
  try {
    await fetchTemplate({
      template: templateRef,
      dir: template,
      step: "channels",
    });
    const fromFolder = join(template, channelsFolder, channel);
    const toFolder = join(dir, channelsFolder, channel);
    const folderPath = `${channelsFolder}/${channel}`;
    if (!existsSync(fromFolder))
      throw new SetupError({
        step: "channels",
        userMessage: `Couldn't add the ${label} channel`,
        why: `The Totalbot version this bot was made from (${templateRef}) has no ${channel} channel.`,
        fix: "Pick a channel that version has, or ask in the Totalbot repository how to move the bot to a newer version.",
      });
    const manifest = moduleManifestSchema.parse(
      JSON.parse(await readFile(join(fromFolder, "module.json"), "utf8")),
    );

    const folderState = !existsSync(toFolder)
      ? "missing"
      : folderMatches(fromFolder, toFolder)
        ? "already"
        : "edited";
    const registry = await planRegistry({
      dir,
      channel,
      fallbackTemplate: await readFile(
        join(template, channelsFolder, "index.template.ts"),
        "utf8",
      ),
    });
    const packagePath = join(dir, "package.json");
    const packages = addPackages({
      currentSource: await readFile(packagePath, "utf8"),
      template: packageJsonSchema.parse(
        JSON.parse(await readFile(join(template, "package.json"), "utf8")),
      ),
      packages: manifest.packages,
    });
    const restoring = folderState === "missing";
    const registryPath = `${channelsFolder}/index.ts`;
    const leftBehind =
      folderState === "already" &&
      (
        await runGit(["ls-files", "--", folderPath], { cwd: dir })
      ).output.trim() === "";
    const installing =
      restoring ||
      leftBehind ||
      packages !== null ||
      registry.write !== undefined;
    // An untracked matching folder means an earlier run died part way, so its changes to these files are setup's own.
    const writes = [
      ...(restoring ? [folderPath] : []),
      ...(registry.write !== undefined || leftBehind ? [registryPath] : []),
      ...(packages !== null || leftBehind ? ["package.json"] : []),
      ...(installing ? ["pnpm-lock.yaml"] : []),
    ];

    const listedUnsaved =
      !leftBehind &&
      registry.write === undefined &&
      registry.edited !== true &&
      (await dirtyPaths(dir, [registryPath])).length > 0;
    if (listedUnsaved)
      throw new SetupError({
        step: "channels",
        userMessage: `Your change to ${registryPath} isn't committed`,
        why: `It lists the ${label} channel on this computer, but Vercel builds the bot from GitHub, which doesn't have the change.`,
        fix: `Commit and push ${registryPath}, then run setup again.`,
        nextCommand: "resume",
      });
    const unsaved = await dirtyPaths(dir, leftBehind ? [] : writes);
    if (unsaved.length > 0)
      throw new SetupError({
        step: "channels",
        userMessage: `You have unsaved changes in ${unsaved.join(", ")}.`,
        why: `Setup adds the ${label} channel by changing these files and saving them as a commit, which would mix in your changes.`,
        fix: "Commit or set aside your changes, then run setup again.",
        nextCommand: "resume",
      });

    if (folderState === "edited")
      log.info(
        `The ${channel} channel folder has your changes, so setup left it as it is.`,
      );
    const headBefore = (await runGit(["rev-parse", "HEAD"], { cwd: dir }))
      .output;
    const dirtyBefore = await dirtyPaths(dir, [
      registryPath,
      "package.json",
      "pnpm-lock.yaml",
    ]);
    const written: string[] = [];
    try {
      if (restoring) {
        mkdirSync(toFolder, { recursive: true });
        cpSync(fromFolder, toFolder, { recursive: true });
      }
      if (registry.write !== undefined) {
        await writeFile(join(dir, registryPath), registry.write);
        written.push(registryPath);
      }
      if (packages !== null) {
        await writeFile(packagePath, packages);
        written.push("package.json");
      }
      if (installing) {
        written.push("pnpm-lock.yaml");
        const installed = await machine.run(
          "pnpm",
          ["install", "--no-frozen-lockfile"],
          { cwd: dir },
        );
        if (installed.code !== 0)
          throw new SetupError({
            step: "channels",
            userMessage: `Couldn't install the ${label} channel's packages`,
            why: "pnpm install failed.",
            fix: "Run `pnpm install` in the bot's folder to see why, and fix what it reports.",
            cause: new Error(installed.stderr.slice(-2000)),
          });
      }
      await commitAndPush({
        dir,
        message: `Add the ${label} channel`,
        paths: [...writes, ...(leftBehind ? [folderPath] : [])].filter((path) =>
          existsSync(join(dir, path)),
        ),
        gh,
      });
    } catch (caught) {
      const headNow = (await runGit(["rev-parse", "HEAD"], { cwd: dir }))
        .output;
      if (headNow === headBefore)
        await undoWrites({
          dir,
          files: written.filter((file) => !dirtyBefore.includes(file)),
          folder: restoring ? toFolder : undefined,
        }).catch(() =>
          log.info("Setup couldn't put back the files it changed."),
        );
      throw caught;
    }
    if (registry.edited) {
      const name = `${channel}Channel`;
      throw new SetupError({
        step: "channels",
        userMessage:
          "The channel list in src/modules/channels/index.ts has your changes, so setup didn't edit it.",
        why: `The ${label} channel's code is back, but the bot won't load it until it's in that list.`,
        fix: `Add \`import { ${name} } from "~/modules/channels/${channel}/channel";\` with the other imports and \`${name}\` to the channelModules list, commit and push the change, then run setup again.`,
        nextCommand: "resume",
      });
    }
    return restoring ? "restored" : folderState;
  } finally {
    await rm(template, { recursive: true, force: true });
  }
}

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { parseJson } from "../../../http/_utils/parse-json.ts";
import { moduleManifestSchema } from "../../../prune/module-manifest.ts";
import { packageJsonSchema } from "../../../prune/_utils/remove-packages.ts";
import type { ChannelId } from "../../../prune/selection.ts";
import { runGit } from "../../github/_utils/run-git.ts";
import { registryListsChannel } from "./registry-lists-channel.ts";

const channelsFolder = "src/modules/channels";
const dependencyFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];
const dependenciesSchema = z.record(z.string(), z.string());

export async function channelInPlace(input: {
  dir: string;
  channel: ChannelId;
}): Promise<boolean> {
  const { dir, channel } = input;
  const folderPath = `${channelsFolder}/${channel}`;
  if (!existsSync(join(dir, folderPath, "module.json"))) return false;
  const read = async (path: string) =>
    (await readFile(join(dir, path), "utf8").catch(() => undefined)) ?? "";
  const manifest = moduleManifestSchema.safeParse(
    parseJson(await read(`${folderPath}/module.json`)),
  );
  if (!manifest.success) return false;
  if (!registryListsChannel(await read(`${channelsFolder}/index.ts`), channel))
    return false;
  const packageJson = packageJsonSchema.safeParse(
    parseJson(await read("package.json")),
  );
  if (!packageJson.success) return false;
  const installed = (name: string) =>
    dependencyFields.some(
      (field) =>
        dependenciesSchema.safeParse(packageJson.data[field]).data?.[name] !==
        undefined,
    );
  if (!manifest.data.packages.every(installed)) return false;

  const paths = [
    folderPath,
    `${channelsFolder}/index.ts`,
    "package.json",
    "pnpm-lock.yaml",
  ];
  const [tracked, status, pushed] = await Promise.all([
    runGit(["ls-files", "--", folderPath], { cwd: dir }),
    runGit(["status", "--porcelain", "--", ...paths], { cwd: dir }),
    runGit(["diff", "--quiet", "origin/main", "HEAD", "--", ...paths], {
      cwd: dir,
    }),
  ]);
  return (
    tracked.code === 0 &&
    tracked.output.trim() !== "" &&
    status.code === 0 &&
    status.output.trim() === "" &&
    pushed.code === 0
  );
}

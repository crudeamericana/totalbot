import { rm } from "node:fs/promises";
import { join } from "node:path";
import { runGit } from "../../github/_utils/run-git.ts";

/** Puts back what setup wrote: files go back to HEAD (a file HEAD lacks is deleted) and a folder setup created is removed. */
export async function undoWrites(input: {
  dir: string;
  files: string[];
  folder?: string;
}): Promise<void> {
  const { dir } = input;
  if (input.folder !== undefined)
    await rm(input.folder, { recursive: true, force: true });
  for (const file of input.files) {
    const tracked = await runGit(["ls-files", "--error-unmatch", "--", file], {
      cwd: dir,
    });
    if (tracked.code === 0)
      await runGit(["checkout", "HEAD", "--", file], { cwd: dir });
    else await rm(join(dir, file), { force: true });
  }
}

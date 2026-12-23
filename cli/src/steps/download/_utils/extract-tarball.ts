import * as fs from "node:fs/promises";
import { extract } from "tar";

/** Unpacks a gzipped GitHub tarball into `dir`, dropping its `<owner>-<repo>-<sha>/` top folder. */
export async function extractTarball(
  bytes: Uint8Array,
  dir: string,
): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await extract({ input: bytes, fs, cwd: dir, strip: 1 });
}

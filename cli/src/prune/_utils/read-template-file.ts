import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { missingTemplateFileError } from "./missing-template-file-error.ts";

export function readTemplateFile(
  rootDir: string,
  relativePath: string,
): string {
  if (!existsSync(join(rootDir, relativePath))) {
    throw missingTemplateFileError(rootDir, relativePath);
  }
  return readFileSync(join(rootDir, relativePath), "utf8");
}

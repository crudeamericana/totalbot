import type { z } from "zod";
import { readTemplateFile } from "./read-template-file.ts";
import { templateBugError } from "./template-bug-error.ts";
import { truncatedTemplateFileError } from "./truncated-template-file-error.ts";

export function readTemplateJson<Schema extends z.ZodType>(
  rootDir: string,
  relativePath: string,
  schema: Schema,
): z.infer<Schema> {
  const source = readTemplateFile(rootDir, relativePath);
  const parsed = (() => {
    try {
      return schema.safeParse(JSON.parse(source));
    } catch (caught) {
      const cause = caught instanceof Error ? caught : undefined;
      throw truncatedTemplateFileError(rootDir, relativePath, cause);
    }
  })();
  if (!parsed.success) {
    throw templateBugError(`${relativePath} has the wrong shape`);
  }
  return parsed.data;
}

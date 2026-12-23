import { srcRelativePath } from "./file-path.ts";

const procedureFile = /^server\/api\/routers\/[^/]+\/([^/]+)\.ts$/;
const notProcedureSuffix = /\.(?:schema|test|errors)$/;

/** The procedure name (`create` for `routers/bots/create.ts`), or undefined for any other file. */
export function procedureName(filename: string): string | undefined {
  const stem = procedureFile.exec(srcRelativePath(filename) ?? "")?.[1];
  const isProcedure =
    stem !== undefined &&
    stem !== "index" &&
    stem !== "errors" &&
    !notProcedureSuffix.test(stem);
  return isProcedure ? stem : undefined;
}

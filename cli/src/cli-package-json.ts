import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

const packageSchema = z.object({
  version: z.string(),
  engines: z.object({ node: z.string() }),
});

// cli/src/ when run from source, cli/dist/src/ when run from the published build.
const packageJson = ["../package.json", "../../package.json"]
  .map((path) => new URL(path, import.meta.url))
  .find((url) => existsSync(url));

/** cli/package.json, read once from wherever this file runs. */
export const cliPackageJson = packageSchema.parse(
  JSON.parse(
    readFileSync(
      packageJson ?? new URL("../package.json", import.meta.url),
      "utf8",
    ),
  ),
);

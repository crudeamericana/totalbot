import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const appModules = join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "src",
  "modules",
);

// The CLI can't import the app, so it carries copies; this keeps them from drifting.
describe("vendored files", () => {
  it.each(["fill-registry-template.ts", "module-manifest.ts"])(
    "%s is a byte-identical copy of the app's",
    (file) => {
      expect(readFileSync(join(import.meta.dirname, file), "utf8")).toBe(
        readFileSync(join(appModules, file), "utf8"),
      );
    },
  );
});

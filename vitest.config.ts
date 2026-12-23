import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      // Tests run outside React Server Components, where `server-only` throws on import.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    // `**/src` and `**/scripts` rather than one path per package, so this file holds as-is in a generated app.
    include: [
      "**/src/**/*.test.ts",
      "**/scripts/**/*.test.ts",
      "tools/**/*.test.ts",
    ],
    env: { SKIP_ENV_VALIDATION: "1" },
  },
});

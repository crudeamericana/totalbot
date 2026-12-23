import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// The Prisma CLI does not read env files itself; Vercel and CI set the variables directly.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // A getter, so `prisma generate` (postinstall, build, CI) runs without DATABASE_URL.
    // Migrate needs a direct connection; Neon's DATABASE_URL is pooled, so its unpooled URL wins.
    get url(): string {
      const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
      if (!url) {
        throw new Error(
          "DATABASE_URL is required, for example postgres://user:password@localhost:5432/botstack",
        );
      }
      return url;
    },
  },
});

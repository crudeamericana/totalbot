import { afterEach, describe, expect, it, vi } from "vitest";

import prismaConfig from "../prisma.config";

const pooled = "postgres://user:password@pooled.example.com/botstack";
const direct = "postgres://user:password@direct.example.com/botstack";

afterEach(() => vi.unstubAllEnvs());

describe("prisma.config.ts", () => {
  it("migrates over DATABASE_URL_UNPOOLED, since Migrate needs a direct connection", () => {
    vi.stubEnv("DATABASE_URL", pooled);
    vi.stubEnv("DATABASE_URL_UNPOOLED", direct);
    expect(prismaConfig.datasource?.url).toBe(direct);
  });

  it("rejects a non-loopback or transport-overriding migration URL in local AI mode", () => {
    vi.stubEnv("ZIPBOT_MODEL_MODE", "ollama_local");
    vi.stubEnv("DATABASE_URL", "postgres://localhost/db");
    for (const url of [
      direct,
      "postgres://localhost/db?host=remote.example",
      "postgres://localhost/db?%68ost=remote.example",
    ]) {
      vi.stubEnv("DATABASE_URL_UNPOOLED", url);
      expect(() => prismaConfig.datasource?.url).toThrow(
        "loopback-only migration",
      );
    }
    vi.stubEnv("DATABASE_URL_UNPOOLED", "postgres://127.0.0.1/db");
    expect(prismaConfig.datasource?.url).toBe("postgres://127.0.0.1/db");
  });
  it("falls back to DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", pooled);
    vi.stubEnv("DATABASE_URL_UNPOOLED", "");
    expect(prismaConfig.datasource?.url).toBe(pooled);
  });
});

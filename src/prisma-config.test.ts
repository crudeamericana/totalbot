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

  it("falls back to DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", pooled);
    vi.stubEnv("DATABASE_URL_UNPOOLED", "");
    expect(prismaConfig.datasource?.url).toBe(pooled);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanTempDirs,
  stubGithub as stubFetch,
} from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import { checkDatabaseUrl } from "./check-database-url.ts";
import { checkRedisUrl } from "./check-redis-url.ts";
import { ensureStores } from "./stores.ts";
import {
  answers,
  dbUrl,
  input,
  pg,
  redis,
  redisUrl,
  resetClients,
  setup,
} from "./stores-test-helpers.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

vi.mock("pg", async () => (await import("./stores-test-helpers.ts")).pgModule);
vi.mock(
  "redis",
  async () => (await import("./stores-test-helpers.ts")).redisModule,
);

beforeEach(resetClients);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  cleanTempDirs();
});

describe("checkDatabaseUrl", () => {
  it("runs SELECT 1", async () => {
    await checkDatabaseUrl(dbUrl);
    expect(pg.query).toHaveBeenCalledWith("SELECT 1");
  });

  it("names the host and never the password when the connection fails", async () => {
    pg.connect.mockRejectedValue(new Error(`connect ECONNREFUSED ${dbUrl}`));
    const error = await failure(checkDatabaseUrl(dbUrl));
    const shown = [error.userMessage, error.why, error.fix].join("\n");
    expect(shown).toContain("db.example.com");
    expect(shown).not.toContain("FAKE-password");
    expect(error.step).toBe("stores");
  });
});

describe("checkRedisUrl", () => {
  it("sends PING", async () => {
    await checkRedisUrl(redisUrl);
    expect(redis.ping).toHaveBeenCalled();
  });

  it("names the host and never the password when the connection fails", async () => {
    redis.connect.mockRejectedValue(new Error(`ECONNREFUSED ${redisUrl}`));
    const error = await failure(checkRedisUrl(redisUrl));
    const shown = [error.userMessage, error.why, error.fix].join("\n");
    expect(shown).toContain("redis.example.com");
    expect(shown).not.toContain("FAKE-password");
  });
});

describe("ensureStores, existing URLs", () => {
  it("checks both URLs, registers them as secrets and never calls Vercel", async () => {
    const calls = stubFetch(() => undefined);
    const { args, secrets } = input(await setup(), {
      answers: answers({
        database: { kind: "existing", url: dbUrl },
        redis: { kind: "existing", url: redisUrl },
      }),
    });
    expect(await ensureStores(args)).toEqual({
      migrationUrl: dbUrl,
      projectEnv: { DATABASE_URL: dbUrl, REDIS_URL: redisUrl },
    });
    expect(secrets).toEqual(expect.arrayContaining([dbUrl, redisUrl]));
    expect(calls).toEqual([]);
  });

  it("fails naming the host when the database refuses", async () => {
    pg.connect.mockRejectedValue(new Error("ECONNREFUSED"));
    const { args } = input(await setup(), {
      answers: answers({
        database: { kind: "existing", url: dbUrl },
        redis: { kind: "existing", url: redisUrl },
      }),
    });
    const error = await failure(ensureStores(args));
    expect(error.userMessage).toContain("db.example.com");
    expect(JSON.stringify(error.why + error.fix)).not.toContain(
      "FAKE-password",
    );
  });
});

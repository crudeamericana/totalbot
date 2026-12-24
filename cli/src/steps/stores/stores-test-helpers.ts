import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";
import { z } from "zod";
import type { Answers } from "../../answers/answers-schema.ts";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import {
  recordCreated,
  recordIntent,
  saveAnswers,
} from "../../state/setup-state.ts";
import {
  fakeLog,
  json,
  stubGithub as stubFetch,
  tempDir,
  type Call,
} from "../github/github-test-helpers.ts";
import type { ensureStores } from "./stores.ts";

export const dbUrl =
  "postgres://neondb_owner:FAKE-password@db.example.com/neondb";
export const redisUrl = "rediss://default:FAKE-password@redis.example.com:6379";

export const pg = {
  connect: vi.fn<() => Promise<void>>(),
  query: vi.fn<(sql: string) => Promise<object>>(),
};
export const redis = {
  connect: vi.fn<() => Promise<void>>(),
  ping: vi.fn<() => Promise<string>>(),
};

export const pgModule = {
  Client: function Client() {
    return {
      on: () => undefined,
      connect: pg.connect,
      query: pg.query,
      end: () => Promise.resolve(),
    };
  },
};
export const redisModule = {
  createClient: () => ({
    on: () => undefined,
    connect: redis.connect,
    ping: redis.ping,
    destroy: () => undefined,
  }),
};

export function resetClients() {
  pg.connect.mockResolvedValue(undefined);
  pg.query.mockResolvedValue({});
  redis.connect.mockResolvedValue(undefined);
  redis.ping.mockResolvedValue("PONG");
}

export const answers = (overrides: Partial<Answers> = {}): Answers => ({
  ...publicAnswersFixture,
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
  ...overrides,
});

const createBodySchema = z.object({ name: z.string() });

export type Overrides = {
  installs?: (call: Call) => Response | undefined;
  stores?: object[] | (() => object[]);
  products?: object[];
  plans?: object[];
  create?: (call: Call) => Response | undefined;
  env?: object[] | (() => object[]);
};

export const install = (slug: string, id: string) => ({
  id,
  slug,
  integrationId: `oac_${slug}`,
});

export function marketplace(dir: string, overrides: Overrides = {}) {
  const stateAtCreate: string[] = [];
  const calls = stubFetch((call) => {
    const { pathname } = new URL(call.url);
    if (pathname === "/v1/integrations/configurations") {
      const custom = overrides.installs?.(call);
      if (custom) return custom;
      const slug = new URL(call.url).searchParams.get("integrationIdOrSlug");
      return json([install(slug ?? "", `icfg_${slug}`)]);
    }
    if (pathname.endsWith("/plans"))
      return json({ plans: overrides.plans ?? [] });
    if (pathname.endsWith("/products"))
      return json({
        products: overrides.products ?? [
          {
            id: "prd_1",
            slug: pathname.includes("neon") ? "neon" : "upstash-kv",
          },
        ],
      });
    if (pathname === "/v1/storage/stores" && call.method === "GET")
      return json({
        stores: (typeof overrides.stores === "function"
          ? overrides.stores()
          : (overrides.stores ?? [])
        ).map((store) => ({
          status: "available",
          usageQuotaExceeded: false,
          ...store,
        })),
      });
    if (pathname === "/v1/storage/stores/integration/direct") {
      stateAtCreate.push(
        readFileSync(join(dir, ".botstack/setup.json"), "utf8"),
      );
      const custom = overrides.create?.(call);
      if (custom) return custom;
      const { name } = createBodySchema.parse(JSON.parse(call.body ?? "{}"));
      return json(
        { store: { id: `store_${name}`, name, status: "available" } },
        { status: 200 },
      );
    }
    if (pathname.endsWith("/connections")) return json({}, { status: 201 });
    if (pathname === "/v9/projects/prj_1/env")
      return json({
        envs:
          typeof overrides.env === "function"
            ? overrides.env()
            : (overrides.env ?? [
                { key: "DATABASE_URL", type: "sensitive" },
                { key: "REDIS_URL", type: "sensitive" },
              ]),
      });
    return undefined;
  });
  return { calls, stateAtCreate };
}

export async function setup(prior: "none" | "intended" | "created" = "none") {
  const dir = tempDir("botstack-stores-");
  await saveAnswers(dir, publicAnswersFixture);
  if (prior !== "none") {
    await recordIntent(dir, "stores", "neonStore", "my-bot-db");
    await recordIntent(dir, "stores", "upstashStore", "my-bot-redis");
  }
  if (prior === "created") {
    await recordCreated(
      dir,
      "stores",
      "neonStore",
      "my-bot-db",
      "store_my-bot-db",
    );
    await recordCreated(
      dir,
      "stores",
      "upstashStore",
      "my-bot-redis",
      "store_my-bot-redis",
    );
  }
  return dir;
}

export function input(
  dir: string,
  extra: Partial<Parameters<typeof ensureStores>[0]> = {},
) {
  const { log, secrets, lines } = fakeLog();
  const opened: string[] = [];
  return {
    secrets,
    lines,
    opened,
    args: {
      dir,
      answers: answers(),
      vercel: {
        teamId: "team_1",
        teamSlug: "octo",
        projectId: "prj_1",
      },
      log,
      open: (url: string) => opened.push(url),
      acceptTerms: async () => false,
      pollIntervalMs: 1,
      pollTimeoutMs: 30,
      ...extra,
    },
  };
}

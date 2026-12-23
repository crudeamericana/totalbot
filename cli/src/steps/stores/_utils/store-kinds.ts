import { answerEnvNames } from "../../../answers/_utils/raw-answers.ts";

export type StoreKind = "database" | "redis";

/** Vercel Functions run in iad1 unless a project picks another region, and both Neon and Upstash KV offer it; their create call 400s without a region. */
const storeRegion = "iad1";

/** Per-store constants. `requiredEnvKeys` are the app variables the integration puts on the project under the app's own names (Neon also sets DATABASE_URL_UNPOOLED, which the build migrates over). Neon's `auth: false` turns off its managed Better Auth, since the app runs its own. */
export const storeKinds = {
  database: {
    resourceKind: "neonStore",
    nameSuffix: "db",
    integration: "neon",
    productSlug: "neon",
    metadata: { region: storeRegion, auth: false },
    unused: "an unused database",
    label: "Neon",
    created: "Couldn't create the Neon database.",
    limit:
      "your Vercel team has reached the free plan's limit of 1 Neon project.",
    useExisting: `use a Postgres database you already have: set ${answerEnvNames.database} to its URL`,
    requiredEnvKeys: ["DATABASE_URL"],
  },
  redis: {
    resourceKind: "upstashStore",
    nameSuffix: "redis",
    integration: "upstash",
    productSlug: "upstash-kv",
    metadata: { primaryRegion: storeRegion },
    unused: "an unused Redis database",
    label: "Upstash",
    created: "Couldn't create the Upstash Redis database.",
    limit:
      "your Vercel team has reached the free plan's limit of 1 Upstash Redis database.",
    useExisting: `use a Redis database you already have: set ${answerEnvNames.redis} to its URL`,
    requiredEnvKeys: ["REDIS_URL"],
  },
} as const;

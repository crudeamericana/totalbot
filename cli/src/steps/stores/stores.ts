import type { Answers } from "../../answers/answers-schema.ts";
import type { RunLog } from "../../output/run-log.ts";
import { openBrowser } from "../../output/open-browser.ts";
import { checkDatabaseUrl } from "./check-database-url.ts";
import { checkRedisUrl } from "./check-redis-url.ts";
import { storeKinds } from "./_utils/store-kinds.ts";
import {
  ensureMarketplaceStore,
  type MarketplaceInput,
} from "./marketplace.ts";

const fiveMinutesMs = 5 * 60 * 1000;

/**
 * Makes sure the Vercel project has a Postgres and a Redis URL: the ones the user gave (checked here and returned in `projectEnv`), or Marketplace stores connected to the project, whose integrations set the variables themselves.
 * `migrationUrl` is the user's own database URL; it is undefined for a Marketplace database, whose URL Vercel never gives back, and the build migrates that one.
 * The URLs are registered as secrets and never written to setup state.
 */
export async function ensureStores(input: {
  dir: string;
  answers: Answers;
  vercel: {
    teamId: string;
    teamSlug: string;
    projectId: string;
  };
  log: Pick<RunLog, "registerSecret"> & { info(message: string): void };
  open?: (url: string) => void;
  acceptTerms: MarketplaceInput["acceptTerms"];
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  freeOnly?: boolean;
  confirmExistingFree?: MarketplaceInput["confirmExistingFree"];
}): Promise<{
  migrationUrl: string | undefined;
  projectEnv: Record<string, string>;
}> {
  const { answers, log } = input;
  const shared = {
    dir: input.dir,
    vercel: input.vercel,
    log,
    open: input.open ?? openBrowser,
    acceptTerms: input.acceptTerms,
    pollIntervalMs: input.pollIntervalMs ?? 3000,
    pollTimeoutMs: input.pollTimeoutMs ?? fiveMinutesMs,
    freeOnly: input.freeOnly === true,
    confirmExistingFree: input.confirmExistingFree,
  };
  const projectEnv: Record<string, string> = {};

  if (answers.database.kind === "existing") {
    log.registerSecret(answers.database.url);
    await checkDatabaseUrl(answers.database.url);
    projectEnv.DATABASE_URL = answers.database.url;
  } else
    await ensureMarketplaceStore({
      ...shared,
      kind: "database",
      name: `${answers.projectName}-${storeKinds.database.nameSuffix}`,
    });

  if (answers.redis.kind === "existing") {
    log.registerSecret(answers.redis.url);
    await checkRedisUrl(answers.redis.url);
    projectEnv.REDIS_URL = answers.redis.url;
  } else
    await ensureMarketplaceStore({
      ...shared,
      kind: "redis",
      name: `${answers.projectName}-${storeKinds.redis.nameSuffix}`,
    });

  return {
    migrationUrl:
      answers.database.kind === "existing" ? answers.database.url : undefined,
    projectEnv,
  };
}

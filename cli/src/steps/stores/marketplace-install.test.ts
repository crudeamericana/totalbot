import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanTempDirs, json } from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import { ensureStores } from "./stores.ts";
import {
  input,
  install,
  marketplace,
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

describe("ensureStores, installing the integration", () => {
  it("opens the Marketplace page and waits until the integration appears", async () => {
    const dir = await setup();
    const polls = { count: 0 };
    marketplace(dir, {
      installs: (call) => {
        if (
          new URL(call.url).searchParams.get("integrationIdOrSlug") !== "neon"
        )
          return undefined;
        polls.count += 1;
        return polls.count < 3
          ? json([])
          : json([install("neon", "icfg_neon")]);
      },
    });
    const { args, opened } = input(dir);
    await ensureStores(args);
    expect(opened).toEqual(["https://vercel.com/marketplace/neon"]);
    expect(polls.count).toBeGreaterThanOrEqual(3);
  });

  it("installs through accept-terms first, then opens no browser", async () => {
    const dir = await setup();
    const installed = { neon: false };
    marketplace(dir, {
      installs: (call) => {
        if (
          new URL(call.url).searchParams.get("integrationIdOrSlug") !== "neon"
        )
          return undefined;
        return installed.neon ? json([install("neon", "icfg_neon")]) : json([]);
      },
    });
    const asked: string[] = [];
    const { args, opened, lines } = input(dir, {
      acceptTerms: async (integration) => {
        asked.push(integration.slug);
        installed.neon = true;
        return true;
      },
    });
    await ensureStores(args);
    expect(asked).toEqual(["neon"]);
    expect(opened).toEqual([]);
    expect(lines.join("\n")).not.toContain("marketplace");
  });

  it("names the chosen team when it falls back to the browser", async () => {
    const dir = await setup();
    const polls = { count: 0 };
    marketplace(dir, {
      installs: (call) => {
        if (
          new URL(call.url).searchParams.get("integrationIdOrSlug") !== "neon"
        )
          return undefined;
        polls.count += 1;
        return polls.count < 3
          ? json([])
          : json([install("neon", "icfg_neon")]);
      },
    });
    const { args, opened, lines } = input(dir);
    await ensureStores(args);
    expect(opened).toEqual(["https://vercel.com/marketplace/neon"]);
    expect(lines).toContain(
      "Install Neon on your Vercel team octo and accept its terms (if Vercel asks which team, pick octo): https://vercel.com/marketplace/neon",
    );
  });

  it("asks for accept-terms only for an integration that isn't installed", async () => {
    const dir = await setup();
    marketplace(dir);
    const asked: string[] = [];
    const { args } = input(dir, {
      acceptTerms: async (integration) => {
        asked.push(integration.slug);
        return true;
      },
    });
    await ensureStores(args);
    expect(asked).toEqual([]);
  });

  it("gives a resumable error when the integration never appears", async () => {
    const dir = await setup();
    marketplace(dir, { installs: () => json([]) });
    const error = await failure(ensureStores(input(dir).args));
    expect(error.userMessage).toContain("Neon");
    expect(error.fix).toContain("https://vercel.com/marketplace/neon");
    expect(error.fix).toContain(
      "vercel integration accept-terms neon --scope octo",
    );
    expect(error.userMessage).toContain("octo");
    expect(error.step).toBe("stores");
  });
});

describe("ensureStores, resuming after a stop", () => {
  it("doesn't connect a recorded store that already lists the project (Vercel answers 400 to a second connect)", async () => {
    const dir = await setup("created");
    const { calls } = marketplace(dir, {
      stores: [
        {
          id: "store_my-bot-db",
          name: "my-bot-db",
          projectsMetadata: [{ projectId: "prj_1" }],
        },
        {
          id: "store_my-bot-redis",
          name: "my-bot-redis",
          projectsMetadata: [{ projectId: "prj_other" }],
        },
      ],
    });
    await ensureStores(input(dir).args);
    const connects = calls.filter((c) => c.url.includes("/connections"));
    expect(connects.map((c) => new URL(c.url).pathname)).toEqual([
      "/v1/storage/stores/store_my-bot-redis/connections",
    ]);
  });
});

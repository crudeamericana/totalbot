import { beforeEach, describe, expect, it, vi } from "vitest";

const composio = vi.hoisted(() => ({
  create: vi.fn(),
  tools: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("~/env", () => ({
  env: { BOTSTACK_DEFAULT_MODEL: "test/model" },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/memory/memory", () => ({ createMemory: vi.fn() }));
vi.mock("~/server/clients/rate-limit", () => ({
  acquireBotLock: vi.fn(),
  enforceRateLimit: vi.fn(),
}));
vi.mock("~/server/clients/composio", () => ({
  composioClient: () => ({ create: composio.create }),
}));

import { defaultAgentDeps } from "./agent-deps";

describe("defaultAgentDeps", () => {
  beforeEach(() => {
    composio.tools.mockResolvedValue({});
    composio.create.mockResolvedValue({ tools: composio.tools });
  });

  it("creates the Composio session waiting for connections, with multi-account on and slackbot off", async () => {
    const deps = await defaultAgentDeps();
    await deps.composioTools("owner-1");
    expect(composio.create).toHaveBeenCalledWith(expect.any(String), {
      toolkits: { disable: ["slackbot"] },
      manageConnections: { waitForConnections: true },
      multiAccount: {
        enable: true,
        maxAccountsPerToolkit: 5,
        requireExplicitSelection: true,
      },
    });
  });
});

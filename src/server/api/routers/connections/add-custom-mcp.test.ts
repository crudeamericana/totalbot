import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  ComposioUnavailableError,
  CustomMcpRejectedError,
} from "~/server/composio/errors";
import { fakeComposio } from "~/server/testing/fake-composio";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

vi.mock("~/env", () => ({
  env: { BETTER_AUTH_URL: "https://app.example" },
}));
vi.mock("~/server/clients/composio", async () => {
  const { fakeComposio: fake } = await import("~/server/testing/fake-composio");
  return { composioClient: fake.client };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
});
afterEach(() => fakeComposio.reset());
afterAll(async () => {
  await testDatabase.close();
});

const addCustomMcp = (input: {
  name: string;
  url: string;
  auth: "none" | "api_key" | "oauth";
  discoveryUrl?: string;
}) =>
  createTestCaller({ db, userId: "owner-1" }).connections.addCustomMcp(input);

const connectLink = {
  redirectUrl: "https://connect.example/secret-link",
  expiresAt: "2026-12-18T00:00:00Z",
  connectedAccountId: "ca_secret",
};

const statusError = (status: number) =>
  Object.assign(new Error("composio said no"), { status });

describe("connections.addCustomMcp", () => {
  it("refuses an http URL and calls nothing", async () => {
    await expect(
      addCustomMcp({
        name: "Wiki",
        url: "http://mcp.example/mcp",
        auth: "none",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    expect(fakeComposio.createCustomToolkit).not.toHaveBeenCalled();
    expect(await db.customMcpServer.count()).toBe(0);
  });

  it("creates a no-auth server private to the caller and saves it", async () => {
    fakeComposio.createCustomToolkit.mockResolvedValue({
      slug: "CUSTOM_WIKI_AB12C",
      connectLink: null,
    });

    const result = await addCustomMcp({
      name: " Wiki ",
      url: "https://mcp.example/mcp",
      auth: "none",
    });

    expect(fakeComposio.createCustomToolkit).toHaveBeenCalledWith({
      name: "Wiki",
      mcpUrl: "https://mcp.example/mcp",
      authSchemes: [{ mode: "NO_AUTH" }],
      userId: "owner-1",
      callbackUrl: "https://app.example/connections",
    });
    expect(result).toEqual({ slug: "CUSTOM_WIKI_AB12C" });
    expect(await db.customMcpServer.findMany()).toEqual([
      expect.objectContaining({
        ownerId: "owner-1",
        toolkitSlug: "CUSTOM_WIKI_AB12C",
        name: "Wiki",
        url: "https://mcp.example/mcp",
        authScheme: "NO_AUTH",
        discoveryUrl: null,
        connectedAccountId: null,
      }),
    ]);
  });

  it("sends the person to Composio for an API key and stores no link", async () => {
    fakeComposio.createCustomToolkit.mockResolvedValue({
      slug: "CUSTOM_INTERNAL_K7F2Q",
      connectLink,
    });

    const result = await addCustomMcp({
      name: "Internal",
      url: "https://mcp.example/mcp",
      auth: "api_key",
    });

    expect(fakeComposio.createCustomToolkit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "owner-1",
        authSchemes: [
          {
            mode: "API_KEY",
            headers: { Authorization: "Bearer {{generic_api_key}}" },
          },
        ],
      }),
    );
    expect(result).toEqual({
      slug: "CUSTOM_INTERNAL_K7F2Q",
      redirectUrl: connectLink.redirectUrl,
    });
    const saved = JSON.stringify(await db.customMcpServer.findMany());
    expect(saved).not.toContain(connectLink.redirectUrl);
    expect(saved).not.toContain(connectLink.connectedAccountId);
  });

  it("defaults OAuth discovery to the server's well-known path", async () => {
    fakeComposio.createCustomToolkit.mockResolvedValue({
      slug: "CUSTOM_DOCS_Q1W2E",
      connectLink,
    });

    await addCustomMcp({
      name: "Docs",
      url: "https://mcp.example/v1/mcp",
      auth: "oauth",
    });

    const discoveryUrl =
      "https://mcp.example/.well-known/oauth-authorization-server";
    expect(fakeComposio.createCustomToolkit).toHaveBeenCalledWith(
      expect.objectContaining({
        authSchemes: [{ mode: "DCR_OAUTH", discoveryUrl }],
      }),
    );
    expect(await db.customMcpServer.findFirst()).toMatchObject({
      authScheme: "DCR_OAUTH",
      discoveryUrl,
    });
  });

  it("uses the OAuth discovery URL the person gives", async () => {
    await addCustomMcp({
      name: "Docs",
      url: "https://mcp.example/mcp",
      auth: "oauth",
      discoveryUrl: "https://auth.example/.well-known/openid-configuration",
    });

    expect(fakeComposio.createCustomToolkit).toHaveBeenCalledWith(
      expect.objectContaining({
        authSchemes: [
          {
            mode: "DCR_OAUTH",
            discoveryUrl:
              "https://auth.example/.well-known/openid-configuration",
          },
        ],
      }),
    );
  });

  it("maps a Composio rejection to CustomMcpRejectedError and saves nothing", async () => {
    fakeComposio.createCustomToolkit.mockRejectedValue(statusError(400));

    await expect(
      addCustomMcp({
        name: "Wiki",
        url: "https://mcp.example/mcp",
        auth: "none",
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: new CustomMcpRejectedError().userMessage,
    });
    expect(await db.customMcpServer.count()).toBe(0);
  });

  it("maps a Composio outage to ComposioUnavailableError and saves nothing", async () => {
    fakeComposio.createCustomToolkit.mockRejectedValue(statusError(503));

    await expect(
      addCustomMcp({
        name: "Wiki",
        url: "https://mcp.example/mcp",
        auth: "none",
      }),
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: new ComposioUnavailableError().userMessage,
    });
    expect(await db.customMcpServer.count()).toBe(0);
  });

  it("deletes the new toolkit when the row cannot be saved", async () => {
    await db.customMcpServer.create({
      data: {
        ownerId: "owner-2",
        toolkitSlug: "CUSTOM_EXAMPLE_AB12C",
        name: "Taken",
        url: "https://other.example/mcp",
        authScheme: "NO_AUTH",
      },
    });

    await expect(
      addCustomMcp({
        name: "Wiki",
        url: "https://mcp.example/mcp",
        auth: "none",
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(fakeComposio.deleteCustomToolkit).toHaveBeenCalledWith(
      "CUSTOM_EXAMPLE_AB12C",
    );
  });
});

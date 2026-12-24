import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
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

describe("connections.addCustomMcp", () => {
  it.each(["none", "api_key", "oauth"] as const)(
    "fails closed for authenticated %s installation",
    async (auth) => {
      await expect(
        addCustomMcp({ name: "Wiki", url: "https://mcp.example/mcp", auth }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(fakeComposio.createCustomToolkit).not.toHaveBeenCalled();
      expect(await db.customMcpServer.count()).toBe(0);
    },
  );
  it("rejects HTTP input before any provider call", async () => {
    await expect(
      addCustomMcp({
        name: "Wiki",
        url: "http://mcp.example/mcp",
        auth: "none",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fakeComposio.createCustomToolkit).not.toHaveBeenCalled();
  });
});

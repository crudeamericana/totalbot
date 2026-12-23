import { expect, it, vi } from "vitest";
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: vi.fn(async () => null) } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
import { POST } from "./route";
it("rejects anonymous owners before processing payload", async () => {
  const response = await POST(
    new Request("https://example.test/api/computer/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"action":"provision"}',
    }),
  );
  expect(response.status).toBe(401);
});

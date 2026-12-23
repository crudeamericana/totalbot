import { expect, it, vi } from "vitest";
vi.mock("~/server/db", () => ({ db: {} }));
import { POST } from "./route";
it("rejects anonymous workers before processing payload", async () => {
  const response = await POST(
    new Request("https://example.test/api/computer/worker", {
      method: "POST",
      body: '{"action":"lease"}',
    }),
  );
  expect(response.status).toBe(401);
});

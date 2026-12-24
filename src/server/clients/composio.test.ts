import { describe, expect, it, vi } from "vitest";
vi.mock("~/env", () => ({ env: { COMPOSIO_API_KEY: undefined } }));
const create = vi.fn();
vi.mock("@composio/core", () => ({ Composio: create }));
describe("optional apps provider", () => {
  it("refuses unconfigured access without constructing a client", async () => {
    const { composioClient } = await import("./composio");
    expect(() => composioClient()).toThrow("apps provider not configured");
    expect(create).not.toHaveBeenCalled();
  });
});

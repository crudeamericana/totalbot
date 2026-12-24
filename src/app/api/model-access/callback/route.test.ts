import { beforeEach, describe, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({ session: vi.fn(), finish: vi.fn() }));
vi.mock("~/server/better-auth", () => ({
  auth: { api: { getSession: m.session } },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/env", () => ({
  env: {
    BETTER_AUTH_URL: "https://zip.example",
    BETTER_AUTH_SECRET: "fixture-secret",
  },
}));
vi.mock("~/server/model-access/service", () => ({
  checkedOrigin: () => "https://zip.example",
  finishFree: m.finish,
}));
import { GET } from "./route";
describe("model callback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.session.mockResolvedValue({
      user: { id: "owner" },
      session: { id: "session-1" },
    });
  });
  it("never exchanges foreign, anonymous or duplicate callback values; redirects without code", async () => {
    m.session.mockResolvedValueOnce(null);
    const cases = [
      "https://zip.example/api/model-access/callback?code=c&state=s",
      "https://foreign.example/api/model-access/callback?code=c&state=s",
      "https://zip.example/api/model-access/callback?code=c&code=x&state=s",
    ];
    for (const url of cases) {
      const r = await GET(new Request(url));
      expect(r.status).toBe(303);
      expect(r.headers.get("Location")).toBe(
        "https://zip.example/model?connection=retry",
      );
    }
    expect(m.finish).not.toHaveBeenCalled();
    const r = await GET(
      new Request(
        "https://zip.example/api/model-access/callback?code=c&state=s",
      ),
    );
    expect(m.finish).toHaveBeenCalledExactlyOnceWith(
      {},
      "owner",
      "session-1",
      "s",
      "c",
      "fixture-secret",
    );
    expect(r.headers.get("Location")).toBe(
      "https://zip.example/model?connection=connected",
    );
    expect(r.headers.get("Referrer-Policy")).toBe("no-referrer");
  });
});

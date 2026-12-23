import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotonRequestError } from "~/server/clients/photon/errors";

vi.mock("~/env", () => ({
  env: { PHOTON_API_KEY: "test-photon-key", PHOTON_PROJECT_ID: "pho_prj_test" },
}));

const { releaseSharedLine } =
  await import("~/server/clients/photon/release-shared-line");

afterEach(() => vi.unstubAllGlobals());

describe("releaseSharedLine", () => {
  it("deletes the assignment", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "pho_asg_1" }, { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await releaseSharedLine("pho_asg_1");

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://api.photon.codes/v1/projects/pho_prj_test/platforms/imessage/assignments/pho_asg_1",
    );
    expect(init?.method).toBe("DELETE");
  });

  it("treats an assignment that is already gone as released", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({ code: "NOT_FOUND", status: 404 }, { status: 404 }),
      ),
    );

    await expect(releaseSharedLine("pho_asg_1")).resolves.toBeUndefined();
  });

  it("throws on other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => Response.json({}, { status: 503 })),
    );

    await expect(releaseSharedLine("pho_asg_1")).rejects.toBeInstanceOf(
      PhotonRequestError,
    );
  });
});

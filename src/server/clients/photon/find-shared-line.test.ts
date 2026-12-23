import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({
  env: { PHOTON_API_KEY: "test-photon-key", PHOTON_PROJECT_ID: "pho_prj_test" },
}));

const { findSharedLine } =
  await import("~/server/clients/photon/find-shared-line");

afterEach(() => vi.unstubAllGlobals());

const assignment = (id: string, handle: string) => ({
  id,
  handle,
  assignedPhoneNumber: "+15550000007",
  optIn: "received",
  platform: "imessage",
  projectId: "pho_prj_test",
  createdAt: "2026-12-17T12:00:00.000Z",
  updatedAt: "2026-12-17T12:00:00.000Z",
});

describe("findSharedLine", () => {
  it("pages through the project's unreleased lines to the phone's", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) =>
      new URL(String(url)).searchParams.get("pageToken") === null
        ? Response.json({
            assignments: [assignment("pho_asg_1", "+15550000001")],
            nextPageToken: "page-2",
          })
        : Response.json({
            assignments: [assignment("pho_asg_7", "+15550000000")],
          }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(findSharedLine({ phone: "+15550000000" })).resolves.toEqual({
      assignmentId: "pho_asg_7",
      botNumber: "+15550000007",
    });
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual([
      "https://api.photon.codes/v1/projects/pho_prj_test/platforms/imessage/assignments?pageSize=200",
      "https://api.photon.codes/v1/projects/pho_prj_test/platforms/imessage/assignments?pageSize=200&pageToken=page-2",
    ]);
  });

  it("returns null when no line holds the phone", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({
          assignments: [assignment("pho_asg_1", "+15550000001")],
        }),
      ),
    );

    await expect(findSharedLine({ phone: "+15550000000" })).resolves.toBe(null);
  });
});

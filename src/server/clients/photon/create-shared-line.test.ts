import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PhotonCapacityError,
  PhotonRequestError,
} from "~/server/clients/photon/errors";

vi.mock("~/env", () => ({
  env: { PHOTON_API_KEY: "test-photon-key", PHOTON_PROJECT_ID: "pho_prj_test" },
}));

const { createSharedLine } =
  await import("~/server/clients/photon/create-shared-line");

afterEach(() => vi.unstubAllGlobals());

const stubFetch = (response: () => Response) => {
  const fetchMock = vi.fn<typeof fetch>(async () => response());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("createSharedLine", () => {
  it("creates an assignment for the phone and returns the bot's number", async () => {
    const fetchMock = stubFetch(() =>
      Response.json(
        {
          id: "pho_asg_1",
          handle: "+15550000000",
          assignedPhoneNumber: "+15550000001",
          optIn: { state: "pending" },
          platform: "imessage",
          projectId: "pho_prj_test",
          createdAt: "2026-12-17T12:00:00Z",
          updatedAt: "2026-12-17T12:00:00Z",
        },
        { status: 201 },
      ),
    );

    await expect(createSharedLine({ phone: "+15550000000" })).resolves.toEqual({
      assignmentId: "pho_asg_1",
      botNumber: "+15550000001",
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://api.photon.codes/v1/projects/pho_prj_test/platforms/imessage/assignments",
    );
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ handle: "+15550000000" });
  });

  it("maps a full plan to PhotonCapacityError", async () => {
    stubFetch(() =>
      Response.json(
        {
          code: "SHARED_LINE_CAP_EXCEEDED",
          status: 409,
          title: "Shared line cap exceeded",
          type: "about:blank",
        },
        { status: 409 },
      ),
    );

    const error = await createSharedLine({ phone: "+15550000000" }).catch(
      (caught: Error) => caught,
    );
    expect(error).toBeInstanceOf(PhotonCapacityError);
    expect(error).toMatchObject({
      userMessage: "This bot has reached its limit of 25 iMessage numbers.",
    });
  });

  it("keeps Photon's problem code on other failures", async () => {
    stubFetch(() =>
      Response.json(
        { code: "ASSIGNMENT_EXISTS", status: 409, title: "Exists" },
        { status: 409 },
      ),
    );

    await expect(
      createSharedLine({ phone: "+15550000000" }),
    ).rejects.toMatchObject({
      constructor: PhotonRequestError,
      status: 409,
      code: "ASSIGNMENT_EXISTS",
    });
  });
});

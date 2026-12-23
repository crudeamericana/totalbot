import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotonRequestError } from "~/server/clients/photon/errors";

vi.mock("~/env", () => ({
  env: { PHOTON_API_KEY: "test-photon-key", PHOTON_PROJECT_ID: "pho_prj_test" },
}));

const { sendPhotonText } =
  await import("~/server/clients/photon/send-photon-text");

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () =>
    Response.json({ id: "pho_msg_1" }, { status: 202 }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const sentBodies = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

describe("sendPhotonText", () => {
  it("posts each part in order with the bearer header", async () => {
    await sendPhotonText({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
      text: "first part\n\nsecond part",
      limit: 12,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(String(url)).toBe(
        "https://api.photon.codes/v1/projects/pho_prj_test/messages",
      );
      expect(init?.method).toBe("POST");
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe("Bearer test-photon-key");
      expect(headers.get("photon-version")).toBe("2026-07-01");
      expect(headers.get("content-type")).toBe("application/json");
    }
    expect(sentBodies()).toEqual([
      {
        spaceId: "pho_spc_1",
        senderId: "pho_usr_agent",
        content: { type: "text", format: "plain", text: "first part" },
      },
      {
        spaceId: "pho_spc_1",
        senderId: "pho_usr_agent",
        content: { type: "text", format: "plain", text: "second part" },
      },
    ]);
  });

  it("maps a 4xx to PhotonRequestError without the response body in userMessage", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json(
        {
          code: "VALIDATION_FAILED",
          status: 422,
          title: "secret-looking provider detail",
          type: "about:blank",
        },
        { status: 422 },
      ),
    );

    const error = await sendPhotonText({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
      text: "hello",
      limit: 4000,
    }).catch((caught: Error) => caught);

    expect(error).toBeInstanceOf(PhotonRequestError);
    expect(error).toMatchObject({
      userMessage: "Couldn't reach Photon. Try again in a minute.",
      status: 422,
      code: "VALIDATION_FAILED",
    });
    expect(JSON.stringify(error)).not.toContain("secret-looking");
    expect(error instanceof Error && error.message).not.toContain(
      "secret-looking",
    );
  });

  it("stops at the first failed part", async () => {
    fetchMock.mockImplementationOnce(async () =>
      Response.json({}, { status: 500 }),
    );

    await expect(
      sendPhotonText({
        spaceId: "pho_spc_1",
        senderId: "pho_usr_agent",
        text: "first part\n\nsecond part",
        limit: 12,
      }),
    ).rejects.toBeInstanceOf(PhotonRequestError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

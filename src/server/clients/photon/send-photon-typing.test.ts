import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({
  env: { PHOTON_API_KEY: "test-photon-key", PHOTON_PROJECT_ID: "pho_prj_test" },
}));

const { sendPhotonTyping } =
  await import("~/server/clients/photon/send-photon-typing");

afterEach(() => vi.unstubAllGlobals());

describe("sendPhotonTyping", () => {
  it("posts a typing indicator to the space as the agent", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({}, { status: 202 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendPhotonTyping({ spaceId: "pho_spc_1", senderId: "pho_usr_agent" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe(
      "https://api.photon.codes/v1/projects/pho_prj_test/messages",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      spaceId: "pho_spc_1",
      senderId: "pho_usr_agent",
      content: { type: "typing", active: true },
    });
  });
});

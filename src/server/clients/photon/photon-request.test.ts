import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PhotonNotConfiguredError,
  PhotonRequestError,
} from "~/server/clients/photon/errors";

const env = vi.hoisted(
  (): { PHOTON_API_KEY?: string; PHOTON_PROJECT_ID?: string } => ({
    PHOTON_API_KEY: "test-photon-key",
    PHOTON_PROJECT_ID: "pho_prj_test",
  }),
);
vi.mock("~/env", () => ({ env }));

const { photonRequest } =
  await import("~/server/clients/photon/photon-request");

afterEach(() => {
  vi.unstubAllGlobals();
  env.PHOTON_API_KEY = "test-photon-key";
  env.PHOTON_PROJECT_ID = "pho_prj_test";
});

describe("photonRequest", () => {
  it("throws PhotonNotConfiguredError without an API key, before any call", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    env.PHOTON_API_KEY = undefined;

    await expect(
      photonRequest({ method: "GET", path: "/messages" }),
    ).rejects.toBeInstanceOf(PhotonNotConfiguredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws PhotonNotConfiguredError without a project id", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>());
    env.PHOTON_PROJECT_ID = undefined;

    await expect(
      photonRequest({ method: "GET", path: "/messages" }),
    ).rejects.toBeInstanceOf(PhotonNotConfiguredError);
  });

  it("gives up on a call that hangs past 15 seconds", async () => {
    const hung = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(hung.signal);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("timed out", "TimeoutError")),
            );
          }),
      ),
    );

    const request = photonRequest({ method: "GET", path: "/messages" });
    hung.abort();
    await expect(request).rejects.toMatchObject({
      constructor: PhotonRequestError,
      status: null,
    });
    expect(timeout).toHaveBeenCalledWith(15_000);
    timeout.mockRestore();
  });

  it("maps a network failure to PhotonRequestError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        throw new TypeError("fetch failed");
      }),
    );

    await expect(
      photonRequest({ method: "GET", path: "/messages" }),
    ).rejects.toMatchObject({
      constructor: PhotonRequestError,
      status: null,
      code: null,
    });
  });

  it("keeps a failure without a problem body as PhotonRequestError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response("<html>", { status: 502 })),
    );

    await expect(
      photonRequest({ method: "GET", path: "/messages" }),
    ).rejects.toMatchObject({ status: 502, code: null });
  });
});

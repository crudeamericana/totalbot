import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import { callPhoton } from "./call-photon.ts";
import { photonErrorCode } from "./photon-error-code.ts";

afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(body, { status }))),
  );
const view = () =>
  callPhoton({
    token: async () => "test-photon-token",
    method: "GET",
    path: "/v1/projects/pho_prj_1",
    schema: z.looseObject({ projectId: z.string() }),
    step: "channels",
  }).then(
    (): Error => expect.unreachable("expected a failure"),
    (error: Error) => error,
  );

describe("callPhoton", () => {
  it("maps Photon's problem document to a SetupError that names the re-run", async () => {
    answer(
      403,
      JSON.stringify({
        type: "https://photon.codes/docs/problems/forbidden",
        title: "Forbidden.",
        status: 403,
        code: "PROJECT_ACCESS_DENIED",
        detail: "You are not a member of this project.",
      }),
    );
    const error = await view();

    expect(error).toBeInstanceOf(SetupError);
    expect(error instanceof SetupError && error.why).toBe(
      "Photon said: Forbidden. You are not a member of this project.",
    );
    expect(error instanceof SetupError && error.nextCommand).toBe("resume");
    expect(photonErrorCode(error)).toBe("PROJECT_ACCESS_DENIED");
  });

  it("reads a bare 404 as NOT_FOUND", async () => {
    answer(404, "");
    const error = await view();
    expect(error instanceof SetupError && error.why).toBe(
      "Photon answered with status 404.",
    );
    expect(photonErrorCode(error)).toBe("NOT_FOUND");
  });

  it("accepts a project without deletedAt and says when a reply has another shape", async () => {
    answer(200, JSON.stringify({ id: 1 }));
    const error = await view();
    expect(error.message).toBe(
      "Photon sent back something the setup didn't expect",
    );
    expect(photonErrorCode(error)).toBeUndefined();
  });
});

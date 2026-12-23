import "server-only";
import { z } from "zod";
import { env } from "~/env";
import { log } from "~/server/clients/log";
import {
  PhotonCapacityError,
  PhotonNotConfiguredError,
  PhotonRequestError,
} from "~/server/clients/photon/errors";

const photonApiUrl = "https://api.photon.codes/v1";
const photonApiVersion = "2026-07-01";

const problem = z.object({ code: z.string() });
// A hung call would otherwise hold a Settings request open, or eat a channel turn's time inside `after()`.
const photonTimeoutMilliseconds = 15_000;

/** Calls Photon's project API; `path` is relative to the project. Returns the response only when it is ok. */
export const photonRequest = async (input: {
  method: "GET" | "POST" | "DELETE";
  path: string;
  body?: object;
}): Promise<Response> => {
  if (!env.PHOTON_API_KEY) throw new PhotonNotConfiguredError("PHOTON_API_KEY");
  if (!env.PHOTON_PROJECT_ID) {
    throw new PhotonNotConfiguredError("PHOTON_PROJECT_ID");
  }
  const headers = new Headers({
    authorization: `Bearer ${env.PHOTON_API_KEY}`,
    "photon-version": photonApiVersion,
  });
  if (input.body !== undefined) headers.set("content-type", "application/json");

  const response = await fetch(
    `${photonApiUrl}/projects/${env.PHOTON_PROJECT_ID}${input.path}`,
    {
      method: input.method,
      headers,
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
      signal: AbortSignal.timeout(photonTimeoutMilliseconds),
    },
  ).catch(() => null);
  if (response === null) {
    throw new PhotonRequestError({
      path: input.path,
      status: null,
      code: null,
    });
  }
  log.info("Photon request", {
    method: input.method,
    path: input.path,
    status: response.status,
  });
  if (response.ok) return response;

  const parsed = problem.safeParse(await response.json().catch(() => null));
  const code = parsed.success ? parsed.data.code : null;
  if (code === "SHARED_LINE_CAP_EXCEEDED") throw new PhotonCapacityError();
  throw new PhotonRequestError({
    path: input.path,
    status: response.status,
    code,
  });
};

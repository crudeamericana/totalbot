import type { StepLog } from "../../../../setup-context.ts";
import { request } from "../../../../http/request.ts";
import { photonGrantSchema, type PhotonGrant } from "./photon-grant-schema.ts";
import { photonVersion } from "./photon-version.ts";

/** Trades the run's refresh token for a new access token (and Photon's rotated refresh token), both registered as secrets. */
export async function refreshPhotonGrant(
  refreshToken: string,
  log: StepLog,
): Promise<PhotonGrant> {
  const grant = await request("photon", {
    method: "POST",
    path: "/v1/auth/device/token",
    headers: { "Photon-Version": photonVersion },
    body: { grant_type: "refresh_token", refresh_token: refreshToken },
    schema: photonGrantSchema,
    step: "channels",
  });
  log.registerSecret(grant.accessToken);
  if (grant.refreshToken !== undefined) log.registerSecret(grant.refreshToken);
  return { ...grant, refreshToken: grant.refreshToken ?? refreshToken };
}

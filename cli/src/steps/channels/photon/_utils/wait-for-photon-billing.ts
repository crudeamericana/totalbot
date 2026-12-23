import type { PhotonToken } from "./call-photon.ts";
import { callPhoton } from "./call-photon.ts";
import {
  photonProjectSchema,
  type PhotonProject,
} from "./photon-project-schema.ts";
import { waitMs } from "./wait-ms.ts";

const pending = new Set(["pending", "retry_required"]);
const intervalMs = 2000;
const timeoutMs = 2 * 60_000;

/** Reads a new project again every 2 seconds while Photon sets up its billing, as Photon's CLI does, for up to 2 minutes; returns the latest read either way. */
export async function waitForPhotonBilling(
  token: PhotonToken,
  created: PhotonProject,
): Promise<PhotonProject> {
  async function next(
    project: PhotonProject,
    waitedMs: number,
  ): Promise<PhotonProject> {
    if (
      !pending.has(project.billingInitialization ?? "") ||
      waitedMs >= timeoutMs
    )
      return project;
    await waitMs(intervalMs);
    const read = await callPhoton({
      token,
      method: "GET",
      path: `/v1/projects/${encodeURIComponent(project.projectId)}`,
      schema: photonProjectSchema,
      step: "channels",
    });
    return next(read, waitedMs + intervalMs);
  }
  return next(created, 0);
}

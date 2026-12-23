import { z } from "zod";
import type { SetupStep } from "../../../../errors.ts";
import { callPhoton, type PhotonToken } from "./call-photon.ts";

const listSchema = z.looseObject({
  destinations: z.array(
    z.looseObject({
      id: z.string(),
      url: z.string(),
      deletedAt: z.string().nullish(),
    }),
  ),
});

/** The project's live webhook destinations, ids and URLs only. */
export async function listPhotonWebhooks(
  token: PhotonToken,
  projectId: string,
  step: SetupStep,
): Promise<{ id: string; url: string }[]> {
  const listed = await callPhoton({
    token,
    method: "GET",
    path: `/v1/projects/${encodeURIComponent(projectId)}/webhooks/destinations?pageSize=100`,
    schema: listSchema,
    step,
  });
  return listed.destinations
    .filter((destination) => (destination.deletedAt ?? null) === null)
    .map(({ id, url }) => ({ id, url }));
}

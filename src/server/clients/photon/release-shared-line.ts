import "server-only";
import { PhotonRequestError } from "~/server/clients/photon/errors";
import { photonRequest } from "~/server/clients/photon/photon-request";

/** Frees a shared-line assignment; one that is already gone counts as released. */
export const releaseSharedLine = async (
  assignmentId: string,
): Promise<void> => {
  await photonRequest({
    method: "DELETE",
    path: `/platforms/imessage/assignments/${encodeURIComponent(assignmentId)}`,
  }).catch((caught: Error) => {
    if (caught instanceof PhotonRequestError && caught.status === 404) return;
    throw caught;
  });
};

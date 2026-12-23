import "server-only";
import { z } from "zod";
import { photonRequest } from "~/server/clients/photon/photon-request";

const sharedLineAssignment = z.object({
  id: z.string().min(1),
  assignedPhoneNumber: z.string().min(1),
});

/** Gives `phone` a shared iMessage line; the person must text `botNumber` first before the bot can reply. */
export const createSharedLine = async (input: {
  phone: string;
}): Promise<{ assignmentId: string; botNumber: string }> => {
  const response = await photonRequest({
    method: "POST",
    path: "/platforms/imessage/assignments",
    body: { handle: input.phone },
  });
  const assignment = sharedLineAssignment.parse(await response.json());
  return {
    assignmentId: assignment.id,
    botNumber: assignment.assignedPhoneNumber,
  };
};

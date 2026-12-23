import "server-only";
import { z } from "zod";
import { photonRequest } from "~/server/clients/photon/photon-request";

const sharedLineAssignmentPage = z.object({
  assignments: z.array(
    z.object({
      id: z.string().min(1),
      handle: z.string(),
      assignedPhoneNumber: z.string().min(1),
    }),
  ),
  nextPageToken: z.string().min(1).optional(),
});

/** The project's unreleased shared line for `phone`, or null when it has none. */
export const findSharedLine = async (input: {
  phone: string;
  pageToken?: string;
}): Promise<{ assignmentId: string; botNumber: string } | null> => {
  const query = new URLSearchParams({ pageSize: "200" });
  if (input.pageToken !== undefined) query.set("pageToken", input.pageToken);
  const response = await photonRequest({
    method: "GET",
    path: `/platforms/imessage/assignments?${query.toString()}`,
  });
  const page = sharedLineAssignmentPage.parse(await response.json());
  const found = page.assignments.find(
    (assignment) => assignment.handle === input.phone,
  );
  if (found !== undefined) {
    return { assignmentId: found.id, botNumber: found.assignedPhoneNumber };
  }
  if (page.nextPageToken === undefined) return null;
  return findSharedLine({ phone: input.phone, pageToken: page.nextPageToken });
};

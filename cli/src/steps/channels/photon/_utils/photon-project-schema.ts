import { z } from "zod";

/** The fields setup reads from a Photon project. Photon leaves `deletedAt` out of live projects, which Photon's own CLI rejects. */
export const photonProjectSchema = z.looseObject({
  projectId: z.string(),
  slug: z.string(),
  name: z.string(),
  billingInitialization: z.string().optional(),
  deletedAt: z.string().nullish(),
});

export type PhotonProject = z.infer<typeof photonProjectSchema>;

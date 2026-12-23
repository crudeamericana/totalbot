import { z } from "zod";

/** Photon's answer to a device-code or refresh-token grant, as the token and the moment it stops working. */
export const photonGrantSchema = z
  .looseObject({
    access_token: z.string(),
    expires_in: z.number(),
    refresh_token: z.string().optional(),
    user: z.looseObject({ email: z.string() }).optional(),
  })
  .transform((grant) => ({
    accessToken: grant.access_token,
    refreshToken: grant.refresh_token,
    expiresAt: Date.now() + grant.expires_in * 1000,
    email: grant.user?.email,
  }));

export type PhotonGrant = z.output<typeof photonGrantSchema>;

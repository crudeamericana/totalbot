import { z } from "zod";

/** A Photon Beta webhook event (`apiVersion` 2026-07-01). Only `message.received`'s fields are typed; every field is optional so other events parse too. */
export const photonEvent = z.looseObject({
  type: z.string(),
  data: z.looseObject({
    object: z
      .looseObject({
        platform: z.string().optional(),
        content: z
          .looseObject({ type: z.string(), text: z.string().optional() })
          .optional(),
        sentBy: z
          .looseObject({
            id: z.string(),
            handle: z.string(),
            kind: z.string(),
            displayName: z.string().optional(),
            metadata: z.record(z.string(), z.json()).optional(),
          })
          .optional(),
        receivedBy: z.looseObject({ id: z.string() }).optional(),
        space: z.looseObject({ id: z.string() }).optional(),
      })
      .optional(),
  }),
});

export type PhotonEvent = z.infer<typeof photonEvent>;

import { z } from "zod";

/** A Telegram bot as a Photon platform resource. */
export const telegramBotSchema = z.looseObject({
  id: z.string(),
  state: z.string(),
  detail: z.looseObject({ username: z.string().optional() }),
});

/** A Photon platform operation; a Telegram bot setup carries the person's link in `detail.setupUrl` while it runs. */
export const photonOperationSchema = z.looseObject({
  operationId: z.string(),
  state: z.string(),
  detail: z.looseObject({ setupUrl: z.string().optional() }).optional(),
});

/** What reading an operation returns: the operation, and its resource once it succeeded. */
export const telegramOperationReadSchema = z.looseObject({
  operation: photonOperationSchema,
  resource: telegramBotSchema.optional(),
});

export type TelegramOperationRead = z.infer<typeof telegramOperationReadSchema>;

/** A platform operation still going: Photon's `pending` and `running`. */
export const operationInProgress = (state: string) =>
  state === "pending" || state === "running";

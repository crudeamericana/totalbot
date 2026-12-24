import { z } from "zod";
export const id = z.string().min(1).max(160);
export const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("approve"),
    id,
    expectedHash: z.string().regex(/^[a-f0-9]{64}$/),
    approved: z.boolean(),
  }),
]);
export const request = z.strictObject({ accountId: id.optional() });
export const account = z.strictObject({
  id,
  label: z.string().min(1).max(256),
  createdAt: z.string().min(1).max(100),
});
export type Account = z.infer<typeof account>;
export const endpoint = "https://gmail.googleapis.com/gmail/v1/users/me/labels";
export const fields = "labels(id,name,type)";
export const labelsResponse = z.object({
  labels: z
    .array(
      z.object({
        id: z.string().min(1).max(256),
        name: z.string().max(512),
        type: z.enum(["system", "user"]),
      }),
    )
    .max(10000),
});

export const kind = z.enum(["gmail_list_labels", "calendar_list_events"]);
export type ActionKind = z.infer<typeof kind>;
export const calendarEndpoint =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";
export const calendarFields =
  "nextPageToken,items(id,summary,start(date,dateTime,timeZone),end(date,dateTime,timeZone))";
export const calendarLimit = 20;
export const weekMs = 7 * 24 * 60 * 60 * 1000;
export const calendarWindow = z
  .strictObject({
    windowStart: z.iso.datetime(),
    windowEnd: z.iso.datetime(),
  })
  .refine(
    (w) => Date.parse(w.windowEnd) - Date.parse(w.windowStart) === weekMs,
  );
const eventTime = z
  .object({
    date: z.iso.date().optional(),
    dateTime: z.iso.datetime({ offset: true }).optional(),
    timeZone: z.string().max(128).optional(),
  })
  .refine((t) => Boolean(t.date) !== Boolean(t.dateTime));
export const calendarResponse = z.object({
  nextPageToken: z.string().max(2048).optional(),
  items: z
    .array(
      z.object({
        id,
        summary: z.string().max(512).optional(),
        start: eventTime,
        end: eventTime,
      }),
    )
    .max(calendarLimit),
});
export const calendarParams = (window: z.infer<typeof calendarWindow>) => {
  const w = calendarWindow.parse(window);
  return {
    fields: calendarFields,
    timeMin: w.windowStart,
    timeMax: w.windowEnd,
    maxResults: String(calendarLimit),
    singleEvents: "true",
    orderBy: "startTime",
    showDeleted: "false",
  };
};

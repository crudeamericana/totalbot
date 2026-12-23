import { handleSchedule } from "@vercel/schedules";
import { tickDueRoutines } from "~/server/routines/routines-entry";

export const POST = handleSchedule(async () => {
  await tickDueRoutines();
});

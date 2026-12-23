import { z } from "zod";

const serviceStatus = z.enum(["ok", "down"]);

export const checkHealthOutput = z.object({
  database: serviceStatus,
  redis: serviceStatus,
});

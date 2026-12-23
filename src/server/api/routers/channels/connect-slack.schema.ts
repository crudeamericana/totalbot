import { z } from "zod";

export const connectSlackOutput = z.object({ url: z.url() });

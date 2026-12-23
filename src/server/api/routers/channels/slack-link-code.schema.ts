import { z } from "zod";

/** The code to post as `@<bot> link <code>`; it lasts 10 minutes. */
export const slackLinkCodeOutput = z.object({ code: z.string().min(1) });

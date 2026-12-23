import { z } from "zod";

// A remote server on a public domain over https: Composio refuses anything else.
const httpsUrl = z
  .string()
  .trim()
  .pipe(
    z.url({
      protocol: /^https$/,
      hostname: z.regexes.domain,
      error: "Use an https URL",
    }),
  );

export const addCustomMcpInput = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name")
    .max(60, "Use 60 characters or fewer"),
  url: httpsUrl,
  auth: z.enum(["none", "api_key", "oauth"]),
  discoveryUrl: httpsUrl.optional(),
});

export const addCustomMcpOutput = z.object({
  slug: z.string(),
  redirectUrl: z.string().url().optional(),
});

export type AddCustomMcpInput = z.infer<typeof addCustomMcpInput>;

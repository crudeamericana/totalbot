import "server-only";
import { z } from "zod";

/** Composio's logo when it is a URL; a malformed one is dropped so it cannot fail a whole list. */
export const logoUrl = (logo: string | null | undefined) =>
  z.string().url().safeParse(logo).data;

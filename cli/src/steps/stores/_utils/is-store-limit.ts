import { HttpStatusError } from "../../../http/errors.ts";

/** Unverified against live Vercel: the limit shows as 402, 403 or 409 with "limit", "quota", "exceed" or "maximum" in the body, or as the store status `limits-exceeded-suspended-store-count`. */
export function isStoreLimit(error: Error): boolean {
  return (
    error instanceof HttpStatusError &&
    (([402, 403, 409].includes(error.status) &&
      /limit|quota|exceed|maximum/i.test(error.body)) ||
      (error.status === 400 && /no free billing plans/i.test(error.body)))
  );
}

export const suspendedStoreCountStatus =
  "limits-exceeded-suspended-store-count";

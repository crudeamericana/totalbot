import "server-only";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";

// Prisma's default name for `@@unique([ownerId, nameKey])` on Bot, as 0001_init creates it.
const nameKeyIndex = "Bot_ownerId_nameKey_key";

/** True only for a unique violation on (ownerId, nameKey); the main-bot index covers ownerId alone. */
export const isNameKeyViolation = (error: Error) => {
  const violation = uniqueViolation(error);
  return (
    violation !== null &&
    (violation.index === nameKeyIndex || violation.columns.includes("nameKey"))
  );
};

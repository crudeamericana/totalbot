import "server-only";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";

// The partial unique index 0001_init appends by hand: one main bot per owner.
const mainBotIndex = "bot_one_main_per_owner";

/** True for a violation of `bot_one_main_per_owner`, the only unique index on Bot over ownerId alone. */
export const isMainBotViolation = (error: Error) => {
  const violation = uniqueViolation(error);
  if (violation === null) return false;
  const { index, columns } = violation;
  return (
    index === mainBotIndex || (columns.length === 1 && columns[0] === "ownerId")
  );
};

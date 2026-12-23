import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";

/**
 * Which of the owner's bots a message is for: `@name` at the start, matched on `Bot.nameKey` and
 * stripped, else the main bot with the text as sent. Null when the owner has no bots.
 */
export const resolveTargetBot = async (
  db: PrismaClient,
  input: { ownerId: string; text: string },
): Promise<{ botId: string; text: string } | null> => {
  const bots = await db.bot.findMany({
    where: { ownerId: input.ownerId },
    orderBy: [{ isMain: "desc" }, { createdAt: "asc" }],
    select: { id: true, name: true, nameKey: true },
  });
  const main = bots[0];
  if (main === undefined) return null;
  // Longest name first, so "@sous chef" picks "sous chef" over a bot named "sous". Offsets come from the
  // name, not its lowercased key, so a name whose lowercase is longer ("İ") still strips cleanly.
  const named = [...bots]
    .sort((left, right) => right.name.length - left.name.length)
    .map((bot) => {
      const end = 1 + bot.name.length;
      const rest = input.text.slice(end);
      const matches =
        input.text.startsWith("@") &&
        input.text.slice(1, end).toLowerCase() === bot.nameKey &&
        (rest === "" || /^\s/.test(rest));
      return { bot, match: matches ? { end } : null };
    })
    .find(({ match }) => match !== null);
  if (named === undefined || named.match === null)
    return { botId: main.id, text: input.text };
  const rest = input.text.slice(named.match.end).trim();
  // A bare "@name" goes to that bot as sent, rather than as an empty message.
  return { botId: named.bot.id, text: rest === "" ? input.text : rest };
};

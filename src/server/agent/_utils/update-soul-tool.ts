import "server-only";
import type { FileStore } from "@bettermemory/core";
import { tool } from "ai";
import { z } from "zod";
import type { PrismaClient } from "~/generated/prisma/client";
import { BotPalette, BotShape } from "~/generated/prisma/enums";
import { BotNameInvalidError, BotNameTakenError } from "~/server/agent/errors";
import { botName } from "~/server/bots/bot-name.schema";
import { isNameKeyViolation } from "~/server/bots/_utils/is-name-key-violation";
import { toNameKey } from "~/server/bots/_utils/name-key";
import { log } from "~/server/clients/log";
import { memoryFilePath } from "~/server/memory/memory-file-path";

const description = [
  "Rewrite your whole SOUL.md (who you are, what you help with, how you talk) and, optionally, your name, color and shape. Only soul is required; any of the others you give replace the current ones.",
  "Colors: brown warm and grounded, red fiery and direct, orange energetic, amber cheerful and upbeat, green fresh and capable, teal calm and steady, blue sharp and dependable, violet imaginative and bold, pink playful and sweet, gray quiet and serious, cream soft and gentle.",
  "Shapes: ghost plain and friendly, witch_hat magical or showy, cloud dreamy and calm, star bright and upbeat, bull strong and determined, bunny cute and quick, cat curious and independent, book studious, rocket fast and ambitious.",
].join("\n\n");

type UpdateSoulOutput = { ok: true };

// botName's Unicode regex is checked in execute: providers such as xAI reject `\p{...}` in a tool's JSON Schema.
const inputSchema = z.object({
  soul: z.string().min(1).max(8000),
  name: z
    .string()
    .max(32)
    .describe("Letters, numbers, spaces, dashes or underscores.")
    .optional(),
  color: z.enum(BotPalette).optional(),
  shape: z.enum(BotShape).optional(),
});

/**
 * The app's `update_soul`: writes SOUL.md where both presets read it, then the bot's name and look.
 * Built once per turn, so its calls queue up: parallel calls in one step never interleave their SOUL.md and row writes.
 */
export const updateSoulTool = ({
  db,
  files,
  bot,
}: {
  db: PrismaClient;
  files: FileStore;
  bot: { id: string; ownerId: string };
}) => {
  const updateSoul = async (
    raw: z.infer<typeof inputSchema>,
  ): Promise<UpdateSoulOutput> => {
    const name =
      raw.name === undefined ? undefined : botName.safeParse(raw.name);
    if (name?.success === false)
      throw new BotNameInvalidError(
        name.error.issues[0]?.message ?? "That name can't be used.",
      );
    const input = { ...raw, name: name?.data };

    const path = memoryFilePath({
      scope: "bot",
      botId: bot.id,
      ownerId: bot.ownerId,
      path: "SOUL.md",
    });
    const previous = await files.read(path);
    if (!previous.ok) throw previous.error;
    const written = await files.write(path, input.soul);
    if (!written.ok) throw written.error;
    try {
      await db.bot.update({
        where: { id: bot.id },
        data: {
          ...(input.name === undefined
            ? {}
            : { name: input.name, nameKey: toNameKey(input.name) }),
          palette: input.color,
          shape: input.shape,
        },
      });
    } catch (error) {
      // SOUL.md went first, so a failed row update puts it back: a bot never keeps a soul its row doesn't match.
      const restored =
        previous.value === null
          ? await files.delete(path)
          : await files.write(path, previous.value.text);
      if (!restored.ok)
        log.warn("SOUL.md could not be restored", {
          botId: bot.id,
          errorTag: restored.error._tag,
        });
      if (
        input.name !== undefined &&
        error instanceof Error &&
        isNameKeyViolation(error)
      )
        throw new BotNameTakenError(input.name);
      throw error;
    }
    return { ok: true };
  };

  const queue: { last: Promise<UpdateSoulOutput | undefined> } = {
    last: Promise.resolve(undefined),
  };
  return tool({
    description,
    inputSchema,
    execute: (input) => {
      const result = queue.last.then(() => updateSoul(input));
      queue.last = result.catch(() => undefined);
      return result;
    },
  });
};

import {
  betterMemory,
  err,
  StorageError,
  type Plugin,
} from "@bettermemory/core";
import { hermes } from "@bettermemory/core/hermes";
import { openclaw } from "@bettermemory/core/openclaw";
import { prismaStorage } from "@bettermemory/core/prisma";
import { asSchema } from "ai";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSoulTool } from "~/server/agent/_utils/update-soul-tool";
import { runBotTurn } from "~/server/agent/run-bot-turn";
import { resolveTargetBot } from "~/server/channels/resolve-target-bot";
import { toToolErrorResult } from "~/server/errors";
import { memoryFilePath } from "~/server/memory/memory-file-path";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { createAgentTest } from "~/server/testing/agent-test";
import { createTestCaller } from "~/server/testing/test-caller";

const agentTest = await createAgentTest();
const { db, botId, ownerId, chat, setup, userMessage } = agentTest;
const files = await createMemoryFiles(db);
const soulPath = memoryFilePath({
  scope: "bot",
  botId,
  ownerId,
  path: "SOUL.md",
});

const soulTool = updateSoulTool({ db, files, bot: { id: botId, ownerId } });
type SoulInput = Parameters<NonNullable<typeof soulTool.execute>>[0];

// What the bot sees: catchToolErrors turns a throw into `{ ok: false, message }` the same way in a turn.
const updateSoul = async (input: SoulInput) => {
  const { execute } = soulTool;
  if (execute === undefined) throw new Error("update_soul has no execute");
  return Promise.resolve(
    execute(input, { toolCallId: "call-1", messages: [], context: {} }),
  ).catch(toToolErrorResult);
};

const readSoul = async () => {
  const result = await files.read(soulPath);
  if (!result.ok) throw result.error;
  return result.value?.text ?? null;
};

const pipLook = {
  name: "Pip",
  color: "brown",
  shape: "cloud",
} as const;

const createJuno = () =>
  db.bot.create({
    data: {
      id: "bot-juno",
      ownerId,
      name: "Juno",
      nameKey: "juno",
      palette: "teal",
      shape: "ghost",
    },
  });

beforeEach(async () => {
  await agentTest.seed();
});

afterAll(async () => {
  await agentTest.close();
});

describe("update_soul", () => {
  it("writes SOUL.md alone, keeping the name and look", async () => {
    const before = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(await updateSoul({ soul: "I am Nova." })).toEqual({ ok: true });
    expect(await db.bot.findUniqueOrThrow({ where: { id: botId } })).toEqual(
      before,
    );
    expect(await readSoul()).toBe("I am Nova.");
  });

  it("renames and restyles the bot with its soul", async () => {
    expect(await updateSoul({ soul: "I am Pip.", ...pipLook })).toEqual({
      ok: true,
    });
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(bot).toMatchObject({
      name: "Pip",
      nameKey: "pip",
      palette: "brown",
      shape: "cloud",
    });
    const caller = createTestCaller({ db, userId: ownerId });
    expect(await caller.memory.read({ botId, path: "bot/SOUL.md" })).toEqual({
      text: "I am Pip.",
    });
  });

  it("queues two calls in one step, and keeps SOUL.md with the row", async () => {
    const results = await Promise.all([
      updateSoul({ soul: "I am Pip.", ...pipLook }),
      updateSoul({
        soul: "I am Rex.",
        name: "Rex",
        color: "gray",
        shape: "bull",
      }),
    ]);
    expect(results).toEqual([{ ok: true }, { ok: true }]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(bot).toMatchObject({ name: "Rex", shape: "bull" });
    expect(await readSoul()).toBe("I am Rex.");
  });

  it("a racing call with a taken name fails without touching the other call's SOUL.md", async () => {
    await createJuno();
    const results = await Promise.all([
      updateSoul({ soul: "I am Pip.", ...pipLook }),
      updateSoul({ soul: "I am Juno.", ...pipLook, name: "Juno" }),
    ]);
    expect(results).toEqual([
      { ok: true },
      { ok: false, message: "You already have a bot called Juno." },
    ]);
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(bot).toMatchObject({ name: "Pip", palette: "brown" });
    expect(await readSoul()).toBe("I am Pip.");
  });

  it("restyles without renaming", async () => {
    await updateSoul({ soul: "I am Pip.", ...pipLook });
    const before = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(
      await updateSoul({ soul: "I am Pip, horned.", shape: "bull" }),
    ).toEqual({ ok: true });
    const after = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(after).toEqual({ ...before, shape: "bull" });
    expect(await readSoul()).toBe("I am Pip, horned.");
  });

  it("renames and frees the old name", async () => {
    await updateSoul({ soul: "I am Pip.", ...pipLook });
    expect(await resolveTargetBot(db, { ownerId, text: "@pip hi" })).toEqual({
      botId,
      text: "hi",
    });
    await db.bot.create({
      data: {
        id: "bot-main",
        ownerId,
        name: "Main",
        nameKey: "main",
        palette: "teal",
        shape: "ghost",
        isMain: true,
      },
    });
    expect(await updateSoul({ soul: "I am Nova.", name: "Nova" })).toEqual({
      ok: true,
    });
    expect(await resolveTargetBot(db, { ownerId, text: "@pip hi" })).toEqual({
      botId: "bot-main",
      text: "@pip hi",
    });
    expect(await resolveTargetBot(db, { ownerId, text: "@nova hi" })).toEqual({
      botId,
      text: "hi",
    });
  });

  it("keeps Unicode regex out of the tool's JSON Schema, and still checks the name", async () => {
    const { jsonSchema } = asSchema(soulTool.inputSchema);
    expect(JSON.stringify(await jsonSchema)).not.toContain("\\p{");
    expect(
      await updateSoul({ soul: "I am Pip.", ...pipLook, name: "Pip!" }),
    ).toEqual({
      ok: false,
      message: "Use letters, numbers, spaces, dashes or underscores.",
    });
    expect(await readSoul()).toBeNull();
  });

  it("refuses a name another bot has, and puts SOUL.md back", async () => {
    await updateSoul({ soul: "I am Pip.", ...pipLook });
    await createJuno();
    const before = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(
      await updateSoul({ soul: "I am Juno now.", name: "Juno", color: "gray" }),
    ).toEqual({ ok: false, message: "You already have a bot called Juno." });
    expect(await db.bot.findUniqueOrThrow({ where: { id: botId } })).toEqual(
      before,
    );
    expect(await readSoul()).toBe("I am Pip.");
  });

  it("refuses a taken name, and leaves no SOUL.md behind when there was none", async () => {
    await createJuno();
    expect(
      await updateSoul({ soul: "I am Juno.", ...pipLook, name: "Juno" }),
    ).toEqual({ ok: false, message: "You already have a bot called Juno." });
    const bot = await db.bot.findUniqueOrThrow({ where: { id: botId } });
    expect(bot).toMatchObject({ name: "Nova", nameKey: "nova" });
    expect(await readSoul()).toBeNull();
  });

  it("logs only the error tag when SOUL.md cannot be put back", async () => {
    await createJuno();
    const failingDelete = updateSoulTool({
      db,
      files: {
        ...files,
        delete: () => Promise.resolve(err(new StorageError("disk gone"))),
      },
      bot: { id: botId, ownerId },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await Promise.resolve(
      failingDelete.execute?.(
        { soul: "I am a secret soul.", ...pipLook, name: "Juno" },
        { toolCallId: "call-2", messages: [], context: {} },
      ),
    ).catch(toToolErrorResult);
    const logged = warn.mock.calls.map((call) => String(call[0])).join("\n");
    warn.mockRestore();
    expect(logged).toContain('"errorTag":"StorageError"');
    expect(logged).not.toContain("secret soul");
  });

  it.each<[string, Plugin | readonly Plugin[]]>([
    ["openclaw", openclaw()],
    ["hermes", hermes()],
  ])(
    "the %s preset reads the new SOUL.md on the next turn",
    async (_, plugins) => {
      await updateSoul({ soul: "I am Pip, who loves jazz.", ...pipLook });
      // prismaStorage reports once that PGlite has no BM25; keep the test output clean.
      const stdout = vi
        .spyOn(process.stdout, "write")
        .mockImplementation(() => true);
      const memory = betterMemory({
        storage: await prismaStorage(db, { dialect: "postgresql" }),
        plugins: [plugins],
      });
      stdout.mockRestore();
      const { model, deps } = setup([{ text: "Hi" }], { memory });
      const result = await runBotTurn(
        { botId, messages: [userMessage("u1", "Hi")], source: chat },
        deps,
      );
      await result.finished;
      expect(await result.failureMessage).toBeNull();
      expect(JSON.stringify(model.doStreamCalls[0]?.prompt)).toContain(
        "I am Pip, who loves jazz.",
      );
    },
  );
});

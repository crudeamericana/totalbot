import { betterMemory } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryPreset } from "~/modules/memory-presets";
import { createMemoryStorage } from "~/server/memory/_utils/create-memory-storage";
import { memoryFilePath } from "~/server/memory/memory-file-path";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { memoryFolder } from "~/server/memory/memory-folder";
import { createTestDb } from "~/server/testing/test-db";

const botId = "bot-1";
const ownerId = "owner@example.com";

const setup = async () => {
  const { db, close } = await createTestDb();
  // prismaStorage reports once that PGlite has no BM25; keep the test output clean.
  const stdout = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  const storage = await createMemoryStorage(db)
    .catch(async (error) => {
      await close();
      throw error;
    })
    .finally(() => stdout.mockRestore());
  const files = await createMemoryFiles(db).catch(async (error) => {
    await close();
    throw error;
  });
  const instructions = async () =>
    (
      await withMemory(
        betterMemory({ storage, plugins: memoryPreset.plugins }),
        {
          userId: botId,
          groupId: ownerId,
          sessionId: crypto.randomUUID(),
          instructions: "",
        },
      )
    ).instructions;
  return { files, instructions, close };
};

describe(`memory file paths on the ${memoryPreset.id} preset`, () => {
  const fixture: { current?: Awaited<ReturnType<typeof setup>> } = {};
  // PGlite + pgvector + migrations are expensive under concurrent CI load.
  // Keep the actual assertions at the original timeout and always close the
  // private fixture, including on assertion failure.
  beforeEach(async () => {
    fixture.current = await setup();
  }, 60_000);
  afterEach(async () => {
    await fixture.current?.close();
    fixture.current = undefined;
  });
  const current = () => {
    if (!fixture.current) throw Error("Memory fixture not initialized");
    return fixture.current;
  };

  it("writes SOUL.md where the preset reads it", async () => {
    const { files, instructions } = current();
    const path = memoryFilePath({
      scope: "bot",
      botId,
      ownerId,
      path: "SOUL.md",
    });
    await files.write(path, "# SOUL\nI am Test Pip.");
    expect(path).toBe("users/bot-1/SOUL.md");
    expect(await instructions()).toContain("I am Test Pip.");
  });

  it("writes USER.md where the preset reads it", async () => {
    const { files, instructions } = current();
    const path = memoryFilePath({
      scope: "owner",
      botId,
      ownerId,
      path: "USER.md",
    });
    await files.write(path, "Prefer short replies.");
    expect(path).toBe("groups/owner~40example~2ecom/USER.md");
    expect(await instructions()).toContain("Prefer short replies.");
  });

  it("lists a scope's files under its folder", async () => {
    const { files } = current();
    await files.write(
      memoryFilePath({ scope: "bot", botId, ownerId, path: "SOUL.md" }),
      "x",
    );
    const listed = await files.list(
      memoryFolder({ scope: "bot", botId, ownerId }),
    );
    expect(listed.ok && listed.value).toEqual(["users/bot-1/SOUL.md"]);
  });
});

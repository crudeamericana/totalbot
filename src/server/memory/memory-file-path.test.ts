import { betterMemory } from "@bettermemory/core";
import { withMemory } from "@bettermemory/core/ai-sdk";
import { describe, expect, it, vi } from "vitest";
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
  const storage = await createMemoryStorage(db);
  stdout.mockRestore();
  const files = await createMemoryFiles(db);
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
  it("writes SOUL.md where the preset reads it", async () => {
    const { files, instructions, close } = await setup();
    const path = memoryFilePath({
      scope: "bot",
      botId,
      ownerId,
      path: "SOUL.md",
    });
    await files.write(path, "# SOUL\nI am Test Pip.");
    expect(path).toBe("users/bot-1/SOUL.md");
    expect(await instructions()).toContain("I am Test Pip.");
    await close();
  });

  it("writes USER.md where the preset reads it", async () => {
    const { files, instructions, close } = await setup();
    const path = memoryFilePath({
      scope: "owner",
      botId,
      ownerId,
      path: "USER.md",
    });
    await files.write(path, "Prefer short replies.");
    expect(path).toBe("groups/owner~40example~2ecom/USER.md");
    expect(await instructions()).toContain("Prefer short replies.");
    await close();
  });

  it("lists a scope's files under its folder", async () => {
    const { files, close } = await setup();
    await files.write(
      memoryFilePath({ scope: "bot", botId, ownerId, path: "SOUL.md" }),
      "x",
    );
    const listed = await files.list(
      memoryFolder({ scope: "bot", botId, ownerId }),
    );
    expect(listed.ok && listed.value).toEqual(["users/bot-1/SOUL.md"]);
    await close();
  });
});

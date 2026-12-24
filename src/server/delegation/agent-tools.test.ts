import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
const fake = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: fake.generate,
}));
import { delegationTools } from "./agent-tools";
import { createAgentTest } from "~/server/testing/agent-test";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { memoryFilePath } from "~/server/memory/memory-file-path";
describe("specialist model boundary", () => {
  let test: Awaited<ReturnType<typeof createAgentTest>>;
  beforeAll(async () => {
    test = await createAgentTest();
    await test.seed();
  }, 60000);
  afterAll(async () => {
    await test?.close();
  });
  it("passes only a bounded brief and selected role, no tool access or previous chats", async () => {
    const { db, botId, ownerId, setup } = test;
    await db.bot.update({ where: { id: botId }, data: { isMain: true } });
    await db.bot.create({
      data: {
        id: "specialist",
        ownerId,
        name: "Editor",
        nameKey: "editor",
        palette: "blue",
        shape: "book",
      },
    });
    const files = await createMemoryFiles(db);
    await files.write(
      memoryFilePath({
        scope: "bot",
        ownerId,
        botId: "specialist",
        path: "SOUL.md",
      }),
      "You are a meticulous editor.",
    );
    await files.write(
      memoryFilePath({ scope: "bot", ownerId, botId, path: "SOUL.md" }),
      "PRIVATE MAIN MEMORY",
    );
    await db.run.create({
      data: { id: "run-agent", botId, source: "chat", status: "running" },
    });
    const { deps } = setup([]);
    fake.generate.mockResolvedValue({ text: "Use option A." });
    const tools = delegationTools(deps, { id: botId, ownerId }, "run-agent");
    const result = await tools.ask_specialist.execute!(
      { specialistId: "specialist", brief: "Review these options." },
      { toolCallId: "call", messages: [], context: {} },
    );
    expect(result).toMatchObject({
      state: "succeeded",
      result: "Use option A.",
    });
    expect(fake.generate).toHaveBeenCalledTimes(1);
    const args = fake.generate.mock.calls[0]?.[0];
    expect(args.prompt).toContain("You are a meticulous editor.");
    expect(args.prompt).toContain("Review these options.");
    expect(args.prompt).not.toContain("PRIVATE MAIN MEMORY");
    expect(args.tools).toBeUndefined();
    expect(args.maxRetries).toBe(0);
    expect(args.maxOutputTokens).toBe(1000);
  });
});

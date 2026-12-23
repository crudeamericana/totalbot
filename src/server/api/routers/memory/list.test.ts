import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { memoryFilePath } from "~/server/memory/memory-file-path";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const testDatabase = await createTestDb();
const { db } = testDatabase;

const writeFile = async (
  scope: "bot" | "owner",
  path: string,
  text = "text",
) => {
  const files = await createMemoryFiles(db);
  await files.write(
    memoryFilePath({ scope, botId: "bot-1", ownerId: "owner-1", path }),
    text,
  );
};

beforeAll(async () => {
  // prismaStorage reports once that PGlite has no BM25; keep the test output clean.
  const stdout = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  await createMemoryFiles(db);
  stdout.mockRestore();
});

beforeEach(async () => {
  await testDatabase.reset();
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
  await db.bot.create({
    data: {
      id: "bot-1",
      ownerId: "owner-1",
      name: "Nova",
      nameKey: "nova",
      palette: "teal",
      shape: "ghost",
    },
  });
});

afterAll(async () => {
  await testDatabase.close();
});

describe("memory.list", () => {
  it("lists this bot's files and the owner's files", async () => {
    await writeFile("bot", "memory/2026-12-17.md");
    await writeFile("bot", "MEMORY.md");
    await writeFile("bot", "memory/2026-12-16.md");
    await writeFile("bot", "SOUL.md");
    await writeFile("owner", "USER.md");

    const listed = await createTestCaller({
      db,
      userId: "owner-1",
    }).memory.list({ botId: "bot-1" });

    expect(listed.thisBot).toEqual([
      { path: "bot/SOUL.md", label: "SOUL.md" },
      { path: "bot/MEMORY.md", label: "MEMORY.md" },
      { path: "bot/memory/2026-12-17.md", label: "Dec 17 notes" },
      { path: "bot/memory/2026-12-16.md", label: "Dec 16 notes" },
    ]);
    expect(listed.aboutYou).toEqual([
      { path: "owner/USER.md", label: "USER.md" },
    ]);
  });

  it("hides _sessions and _index", async () => {
    await writeFile("bot", "SOUL.md");
    await writeFile("bot", "_sessions/x.json");
    await writeFile("bot", "_index/y");
    await writeFile("owner", "_index/z");

    const listed = await createTestCaller({
      db,
      userId: "owner-1",
    }).memory.list({ botId: "bot-1" });

    expect(listed.thisBot.map((file) => file.path)).toEqual(["bot/SOUL.md"]);
    expect(listed.aboutYou).toEqual([]);
  });

  it("refuses another owner's bot", async () => {
    await expect(
      createTestCaller({ db, userId: "owner-2" }).memory.list({
        botId: "bot-1",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

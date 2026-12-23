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
  botId: string,
  path: string,
  text: string,
) => {
  const files = await createMemoryFiles(db);
  await files.write(
    memoryFilePath({ scope, botId, ownerId: "owner-1", path }),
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
  await db.bot.createMany({
    data: [
      {
        id: "bot-1",
        ownerId: "owner-1",
        name: "Nova",
        nameKey: "nova",
        palette: "teal",
        shape: "ghost",
      },
      {
        id: "bot-2",
        ownerId: "owner-1",
        name: "Pip",
        nameKey: "pip",
        palette: "brown",
        shape: "bull",
      },
    ],
  });
  await writeFile("bot", "bot-1", "SOUL.md", "I am Nova.");
  await writeFile("bot", "bot-1", "_sessions/x.json", "{}");
  await writeFile("bot", "bot-2", "SOUL.md", "I am Pip.");
  await writeFile("owner", "bot-1", "USER.md", "Likes short replies.");
});

afterAll(async () => {
  await testDatabase.close();
});

describe("memory.read", () => {
  it("reads a listed file", async () => {
    const caller = createTestCaller({ db, userId: "owner-1" });
    expect(
      await caller.memory.read({ botId: "bot-1", path: "bot/SOUL.md" }),
    ).toEqual({ text: "I am Nova." });
    expect(
      await caller.memory.read({ botId: "bot-1", path: "owner/USER.md" }),
    ).toEqual({ text: "Likes short replies." });
  });

  it.each([
    "bot/../x",
    "bot/_sessions/x.json",
    "/etc/passwd",
    "owner/../../users/bot-2/SOUL.md",
    "bot/../../bot-2/SOUL.md",
    "other/SOUL.md",
  ])("refuses the path %s outside the two folders", async (path) => {
    await expect(
      createTestCaller({ db, userId: "owner-1" }).memory.read({
        botId: "bot-1",
        path,
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "That memory file isn't there anymore.",
    });
  });

  it("refuses another owner's bot", async () => {
    await expect(
      createTestCaller({ db, userId: "owner-2" }).memory.read({
        botId: "bot-1",
        path: "bot/SOUL.md",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

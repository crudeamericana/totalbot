import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { Prisma } from "~/generated/prisma/client";
import { isMainBotViolation } from "~/server/bots/_utils/is-main-bot-violation";
import { isNameKeyViolation } from "~/server/bots/_utils/is-name-key-violation";
import { uniqueViolation } from "~/server/bots/_utils/unique-violation";

// The P2002 a real Postgres reports through @prisma/adapter-pg (recorded on Postgres 17); PGlite reports columns instead.
const nodePostgresViolation = (index: string) =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
    meta: {
      modelName: "Bot",
      driverAdapterError: {
        name: "DriverAdapterError",
        cause: {
          originalCode: "23505",
          kind: "UniqueConstraintViolation",
          constraint: { index },
          table: "Bot",
        },
      },
    },
  });

describe("uniqueViolation", () => {
  it("reads the index name node-postgres reports", () => {
    expect(
      uniqueViolation(nodePostgresViolation("Bot_ownerId_nameKey_key")),
    ).toEqual({ index: "Bot_ownerId_nameKey_key", columns: [] });
  });

  it("is null for anything but a P2002", () => {
    expect(uniqueViolation(new Error("Bot_ownerId_nameKey_key"))).toBeNull();
  });
});

describe("isNameKeyViolation on real Postgres", () => {
  it("matches the (ownerId, nameKey) index by name", () => {
    expect(
      isNameKeyViolation(nodePostgresViolation("Bot_ownerId_nameKey_key")),
    ).toBe(true);
  });

  it("does not match the main-bot index", () => {
    expect(
      isNameKeyViolation(nodePostgresViolation("bot_one_main_per_owner")),
    ).toBe(false);
  });

  it("names an index the committed migration creates", async () => {
    const migration = await readFile(
      new URL(
        "../../../../prisma/migrations/0001_init/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "Bot_ownerId_nameKey_key"',
    );
  });
});

describe("isMainBotViolation on real Postgres", () => {
  it("matches bot_one_main_per_owner by name", () => {
    expect(
      isMainBotViolation(nodePostgresViolation("bot_one_main_per_owner")),
    ).toBe(true);
  });

  it("does not match the name index", () => {
    expect(
      isMainBotViolation(nodePostgresViolation("Bot_ownerId_nameKey_key")),
    ).toBe(false);
  });
});

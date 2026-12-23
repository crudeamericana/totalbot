import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { findDroppedHandAppendedIndexes } from "~/server/testing/find-dropped-hand-appended-indexes";

const repoRoot = new URL("../../../", import.meta.url);
const migrationsDirectory = new URL("prisma/migrations/", repoRoot);

// `migrate diff --from-empty --to-schema` reads only the schema file; the URL just satisfies prisma.config.ts.
const prismaModeledSql = async () => {
  const prismaCli = createRequire(import.meta.url).resolve(
    "prisma/build/index.js",
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      prismaCli,
      "migrate",
      "diff",
      "--from-empty",
      "--to-schema",
      "prisma/schema.prisma",
      "--script",
    ],
    {
      cwd: repoRoot,
      env: {
        NODE_ENV: "test",
        DATABASE_URL: "postgres://never-connected@localhost:1/botstack",
      },
    },
  );
  return stdout;
};

const committedMigrations = async () => {
  const entries = await readdir(migrationsDirectory, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  return Promise.all(
    names.map(async (name) => ({
      name,
      sql: await readFile(
        new URL(`${name}/migration.sql`, migrationsDirectory),
        "utf8",
      ),
    })),
  );
};

const modeledSql = `
-- CreateIndex
CREATE UNIQUE INDEX "Bot_ownerId_nameKey_key" ON "Bot"("ownerId", "nameKey");
`;

const init = {
  name: "0001_init",
  sql: `${modeledSql}
CREATE UNIQUE INDEX "bot_one_main_per_owner" ON "Bot"("ownerId") WHERE "isMain";
DO $$ BEGIN
    CREATE INDEX IF NOT EXISTS bettermemory_files_bm25 ON bettermemory_files USING bm25 (path);
END $$;
`,
};

describe("findDroppedHandAppendedIndexes", () => {
  it("passes when no later migration drops a hand-appended index", () => {
    expect(
      findDroppedHandAppendedIndexes({ modeledSql, migrations: [init] }),
    ).toEqual([]);
  });

  it("flags a drop that prisma migrate dev generated as drift", () => {
    const drift = {
      name: "0002_rename",
      sql: `-- DropIndex\nDROP INDEX "bot_one_main_per_owner";\nDROP INDEX IF EXISTS "public"."bettermemory_files_bm25";`,
    };
    expect(
      findDroppedHandAppendedIndexes({ modeledSql, migrations: [init, drift] }),
    ).toEqual([
      { index: "bot_one_main_per_owner", migration: "0002_rename" },
      { index: "bettermemory_files_bm25", migration: "0002_rename" },
    ]);
  });

  it("allows dropping and re-creating a hand-appended index to change it", () => {
    const change = {
      name: "0002_change",
      sql: `DROP INDEX "bot_one_main_per_owner";\nCREATE UNIQUE INDEX "bot_one_main_per_owner" ON "Bot"("ownerId") WHERE "isMain" AND true;`,
    };
    expect(
      findDroppedHandAppendedIndexes({
        modeledSql,
        migrations: [init, change],
      }),
    ).toEqual([]);
  });

  it("ignores indexes Prisma models and DROP INDEX inside comments", () => {
    const later = {
      name: "0002_later",
      sql: `-- DROP INDEX "bot_one_main_per_owner";\nDROP INDEX "Bot_ownerId_nameKey_key";`,
    };
    expect(
      findDroppedHandAppendedIndexes({ modeledSql, migrations: [init, later] }),
    ).toEqual([]);
  });
});

describe("committed migrations", () => {
  it("keep every hand-appended index (migrate dev drops an index Prisma does not model)", async () => {
    const modeled = await prismaModeledSql();
    const migrations = await committedMigrations();
    expect(
      findDroppedHandAppendedIndexes({ modeledSql: modeled, migrations }),
      "A committed migration drops an index Prisma does not model (listed below). Delete that DROP INDEX from the migration's SQL; the contributors guide's Database section says why.",
    ).toEqual([]);

    const drift = {
      name: "9999_drift",
      sql: `DROP INDEX "bot_one_main_per_owner";\nDROP INDEX "bettermemory_messages_bm25";\nDROP INDEX "Bot_ownerId_nameKey_key";`,
    };
    expect(
      findDroppedHandAppendedIndexes({
        modeledSql: modeled,
        migrations: [...migrations, drift],
      }),
    ).toEqual([
      { index: "bot_one_main_per_owner", migration: "9999_drift" },
      { index: "bettermemory_messages_bm25", migration: "9999_drift" },
    ]);
  }, 30_000);
});

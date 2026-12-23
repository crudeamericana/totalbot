import "server-only";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PrismaClient } from "~/generated/prisma/client";

const migrationsDirectory = new URL(
  "../../../prisma/migrations/",
  import.meta.url,
);

const applyMigrations = async (pglite: PGlite, names: string[]) => {
  for (const name of names) {
    const sql = await readFile(
      new URL(`${name}/migration.sql`, migrationsDirectory),
      "utf8",
    );
    await pglite.exec(sql);
  }
};

/**
 * An in-memory Postgres (PGlite + pgvector) with the committed migrations applied.
 * `stopBefore` leaves that migration and later ones for `applyRemainingMigrations`.
 */
export const createTestDb = async ({
  stopBefore,
}: { stopBefore?: string } = {}) => {
  const pglite = await PGlite.create({ extensions: { vector } });
  const entries = await readdir(migrationsDirectory, { withFileTypes: true });
  const migrationNames = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const isBeforeStop = (name: string) =>
    stopBefore === undefined || name < stopBefore;
  await applyMigrations(pglite, migrationNames.filter(isBeforeStop));
  const db = new PrismaClient({ adapter: new PrismaPGlite(pglite) });
  return {
    db,
    applyRemainingMigrations: () =>
      applyMigrations(
        pglite,
        migrationNames.filter((name) => !isBeforeStop(name)),
      ),
    reset: async () => {
      const { rows } = await pglite.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
      );
      const tables = rows.map((row) => `"public"."${row.tablename}"`);
      if (tables.length === 0) return;
      await pglite.exec(
        `TRUNCATE TABLE ${tables.join(", ")} RESTART IDENTITY CASCADE`,
      );
    },
    close: async () => {
      await db.$disconnect();
      await pglite.close();
    },
  };
};

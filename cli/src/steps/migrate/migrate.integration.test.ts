import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunLog } from "../../output/run-log.ts";
import { migrate } from "./migrate.ts";

const repoRoot = resolve(import.meta.dirname, "../../../..");
const password = "migratepw";

const committedMigrations = () =>
  readdirSync(join(repoRoot, "prisma", "migrations"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

function docker(args: string[]): string | undefined {
  try {
    return execFileSync("docker", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}

// Windows runners' Docker runs Windows containers, which can't run the Linux Postgres image.
const dockerReachable =
  process.platform !== "win32" &&
  docker(["info", "--format", "{{.ServerVersion}}"]) !== undefined;
const log: RunLog = {
  path: "/dev/null",
  write: () => undefined,
  registerSecret: () => undefined,
  secrets: [],
};

async function waitForPostgres(url: string): Promise<boolean> {
  for (const _attempt of Array.from({ length: 60 })) {
    const client = new Client({ connectionString: url });
    client.on("error", () => undefined);
    try {
      await client.connect();
      await client.end();
      return true;
    } catch {
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  return false;
}

if (!dockerReachable)
  console.warn("migrate integration tests skipped: no reachable Docker daemon");

// 0001_init creates the vector extension, so the image must ship pgvector. Skipped, not failed, where no Docker daemon is reachable.
describe.skipIf(!dockerReachable)("migrate against a real Postgres", () => {
  const state = { container: "", databaseUrl: "", dir: "" };

  beforeAll(async () => {
    state.container =
      docker([
        "run",
        "-d",
        "--rm",
        "-e",
        `POSTGRES_PASSWORD=${password}`,
        "-p",
        "127.0.0.1::5432",
        "pgvector/pgvector:pg17",
      ]) ?? "";
    const mapping = docker(["port", state.container, "5432/tcp"]) ?? "";
    const port = mapping.split(":").at(-1);
    if (!state.container || !port)
      expect.unreachable("Could not start the Postgres container");
    state.databaseUrl = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
    const ready = await waitForPostgres(state.databaseUrl);
    if (!ready)
      expect.unreachable("Postgres did not become ready in 30 seconds");

    state.dir = mkdtempSync(join(tmpdir(), "botstack-migrate-"));
    cpSync(join(repoRoot, "prisma"), join(state.dir, "prisma"), {
      recursive: true,
    });
    cpSync(
      join(repoRoot, "prisma.config.ts"),
      join(state.dir, "prisma.config.ts"),
    );
    symlinkSync(
      join(repoRoot, "node_modules"),
      join(state.dir, "node_modules"),
    );
  }, 120_000);

  afterAll(() => {
    if (state.container) docker(["rm", "-f", state.container]);
    if (state.dir) rmSync(state.dir, { recursive: true, force: true });
  });

  async function query(sql: string): Promise<string[]> {
    const client = new Client({ connectionString: state.databaseUrl });
    await client.connect();
    try {
      const result = await client.query<{ name: string }>(sql);
      return result.rows.map((row) => row.name);
    } finally {
      await client.end();
    }
  }

  it("a fresh database ends with the app's tables and every migration recorded", async () => {
    await migrate({ dir: state.dir, databaseUrl: state.databaseUrl, log });

    const tables = await query(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    expect(tables).toEqual(
      expect.arrayContaining(["Bot", "Thread", "_prisma_migrations"]),
    );
    const applied = await query(
      "SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name",
    );
    expect(applied).toEqual(committedMigrations());
  }, 120_000);

  it("a second run is a no-op", async () => {
    await migrate({ dir: state.dir, databaseUrl: state.databaseUrl, log });
    const applied = await query(
      "SELECT migration_name AS name FROM _prisma_migrations ORDER BY migration_name",
    );
    expect(applied).toEqual(committedMigrations());
  }, 120_000);

  it("an unreachable database fails with a migrate SetupError that hides the url", async () => {
    const unreachable = `postgres://postgres:${password}@127.0.0.1:1/postgres`;
    const error = await migrate({
      dir: state.dir,
      databaseUrl: unreachable,
      log,
    }).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toMatchObject({ _tag: "SetupError", step: "migrate" });
    expect(JSON.stringify(error)).not.toContain(password);
  }, 120_000);
});

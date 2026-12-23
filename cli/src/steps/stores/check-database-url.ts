import { Client } from "pg";
import { SetupError } from "../../errors.ts";
import { hostOf } from "./_utils/host-of.ts";

const connectTimeoutMs = 10_000;

/** Connects once with a 10 second timeout and runs `SELECT 1`; a failure names the host and never the password. */
export async function checkDatabaseUrl(url: string): Promise<void> {
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: connectTimeoutMs,
  });
  client.on("error", () => undefined);
  try {
    await client.connect();
    await client.query("SELECT 1");
  } catch (cause) {
    throw new SetupError({
      step: "stores",
      userMessage: `Could not connect to the database at ${hostOf(url)}`,
      why: "The server refused the connection, didn't answer in 10 seconds, or rejected the login in BOTSTACK_DATABASE_URL.",
      fix: "Check the host, user, password and that the database accepts connections from your machine.",
      cause: cause instanceof Error ? cause : undefined,
    });
  } finally {
    await client.end().catch(() => undefined);
  }
}

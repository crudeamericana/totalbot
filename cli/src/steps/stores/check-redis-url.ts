import { createClient } from "redis";
import { SetupError } from "../../errors.ts";
import { hostOf } from "./_utils/host-of.ts";

const connectTimeoutMs = 10_000;

/** Connects once with a 10 second timeout and sends `PING`; a failure names the host and never the password. */
export async function checkRedisUrl(url: string): Promise<void> {
  const client = createClient({
    url,
    socket: { connectTimeout: connectTimeoutMs, reconnectStrategy: false },
  });
  client.on("error", () => undefined);
  try {
    await client.connect();
    await client.ping();
  } catch (cause) {
    throw new SetupError({
      step: "stores",
      userMessage: `Could not connect to Redis at ${hostOf(url)}`,
      why: "The server refused the connection, didn't answer in 10 seconds, or rejected the login in BOTSTACK_REDIS_URL.",
      fix: "Check the host, password and that Redis accepts connections from your machine (Upstash needs the rediss:// TCP URL).",
      cause: cause instanceof Error ? cause : undefined,
    });
  } finally {
    client.destroy();
  }
}

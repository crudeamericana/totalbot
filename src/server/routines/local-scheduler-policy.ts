import "server-only";

export function supportsLocalRoutineScheduler(
  env: Readonly<{
    ZIPBOT_LOCAL_WEB_ONLY?: string;
    VERCEL?: string;
    DATABASE_URL?: string;
    REDIS_URL?: string;
  }>,
) {
  if (env.ZIPBOT_LOCAL_WEB_ONLY !== "1" || env.VERCEL) return false;
  return [env.DATABASE_URL, env.REDIS_URL].every((value) => {
    try {
      return ["127.0.0.1", "localhost", "[::1]"].includes(
        new URL(value ?? "").hostname,
      );
    } catch {
      return false;
    }
  });
}

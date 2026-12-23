import { SetupError } from "../../errors.ts";
import { redact } from "../../output/redact.ts";
import type { RunLog } from "../../output/run-log.ts";
import { runLocalBin } from "../../run-local-bin.ts";

const minimalEnvKeys = [
  "PATH",
  "HOME",
  "SystemRoot",
  "TEMP",
  "TMP",
  "USERPROFILE",
];

/** Runs `prisma migrate deploy` from the project's own install so a broken database fails before the first deploy. DATABASE_URL goes in env only. A failure names only Prisma's first error code; the full output goes through the log (redacted) and onto the cause only when `verbose` is set. */
export async function migrate(input: {
  dir: string;
  databaseUrl: string;
  log: RunLog;
  verbose?: boolean;
}): Promise<void> {
  input.log.registerSecret(input.databaseUrl);
  const result = await runLocalBin("prisma", ["migrate", "deploy"], {
    cwd: input.dir,
    inheritEnv: false,
    env: {
      ...Object.fromEntries(
        minimalEnvKeys.flatMap((key) => {
          const value = process.env[key];
          return value === undefined ? [] : [[key, value] as const];
        }),
      ),
      DATABASE_URL: input.databaseUrl,
    },
  });
  if (result.code === 0) return;
  const code = /P\d{4}/.exec(result.output)?.[0];
  const missingVector = /extension "vector"/.test(result.output);
  if (input.verbose) input.log.write(result.output);
  throw new SetupError({
    step: "migrate",
    userMessage: "Could not run the database migrations",
    why: code ? `Prisma reported ${code}` : "Prisma failed",
    fix: missingVector
      ? "This database does not have the pgvector extension. Enable it with CREATE EXTENSION vector; or use Neon, which has it."
      : "Check that DATABASE_URL points at an empty or Botstack database you can write to. Run with --verbose to see Prisma's output.",
    cause: input.verbose
      ? new Error(redact(result.output, [input.databaseUrl]))
      : undefined,
  });
}

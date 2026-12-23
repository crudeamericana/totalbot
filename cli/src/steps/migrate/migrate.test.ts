import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupError } from "../../errors.ts";
import type { RunLog } from "../../output/run-log.ts";

const runLocalBin = vi.hoisted(() =>
  vi.fn<
    (
      name: string,
      args: string[],
      options: {
        cwd: string;
        env?: Record<string, string | undefined>;
        inheritEnv?: boolean;
      },
    ) => Promise<{ code: number; output: string }>
  >(),
);
vi.mock("../../run-local-bin.ts", () => ({ runLocalBin }));

const { migrate } = await import("./migrate.ts");

const databaseUrl = "postgres://botuser:FAKE-password@db.example.com:5432/bot";

function fakeLog() {
  const lines: string[] = [];
  const secrets: string[] = [];
  const log: RunLog = {
    path: "/tmp/run.log",
    write: (line) => lines.push(line),
    registerSecret: (value) => secrets.push(value),
    secrets,
  };
  return { log, lines, secrets };
}

async function failure(promise: Promise<void>): Promise<SetupError> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  if (error instanceof SetupError) return error;
  return expect.unreachable("expected a SetupError");
}

afterEach(() => runLocalBin.mockReset());

describe("migrate", () => {
  it("runs prisma migrate deploy in the project with DATABASE_URL in env only", async () => {
    runLocalBin.mockResolvedValue({ code: 0, output: "ok" });
    const { log } = fakeLog();

    await migrate({ dir: "/work/bot", databaseUrl, log });

    const [name, args, options] = runLocalBin.mock.calls[0] ?? [];
    expect(name).toBe("prisma");
    expect(args).toEqual(["migrate", "deploy"]);
    expect(options?.cwd).toBe("/work/bot");
    expect(options?.env?.DATABASE_URL).toBe(databaseUrl);
    expect(options?.inheritEnv).toBe(false);
    expect(JSON.stringify(args)).not.toContain("FAKE-password");
  });

  it("passes exactly the minimal env keys and never the caller's tokens", async () => {
    vi.stubEnv("PATH", "/usr/bin");
    vi.stubEnv("HOME", "/home/me");
    vi.stubEnv("SystemRoot", "C:\\Windows");
    vi.stubEnv("TEMP", "C:\\Temp");
    vi.stubEnv("TMP", undefined);
    vi.stubEnv("USERPROFILE", undefined);
    vi.stubEnv("VERCEL_TOKEN", "vcp_secret");
    vi.stubEnv("GITHUB_TOKEN", "ghp_secret");
    runLocalBin.mockResolvedValue({ code: 0, output: "" });

    await migrate({ dir: "/w", databaseUrl, log: fakeLog().log });

    const options = runLocalBin.mock.calls[0]?.[2];
    expect(Object.keys(options?.env ?? {}).sort()).toEqual([
      "DATABASE_URL",
      "HOME",
      "PATH",
      "SystemRoot",
      "TEMP",
    ]);
    vi.unstubAllEnvs();
  });

  it("tells the user to enable pgvector when the vector extension is missing", async () => {
    runLocalBin.mockResolvedValue({
      code: 1,
      output:
        'Error: P3018\nERROR: extension "vector" is not available\nHINT: install it',
    });
    const error = await failure(
      migrate({ dir: "/w", databaseUrl, log: fakeLog().log }),
    );
    expect(error.why).toBe("Prisma reported P3018");
    expect(error.fix).toContain("CREATE EXTENSION vector;");
    expect(error.fix).toContain("Neon");
  });

  it("registers the database url as a secret before running", async () => {
    const { log, secrets } = fakeLog();
    runLocalBin.mockImplementation(async () => {
      expect(secrets).toContain(databaseUrl);
      return { code: 0, output: "" };
    });
    await migrate({ dir: "/work/bot", databaseUrl, log });
    expect(runLocalBin).toHaveBeenCalledOnce();
  });

  it("quotes only Prisma's error code when it fails", async () => {
    runLocalBin.mockResolvedValue({
      code: 1,
      output: `Error: P3009\nmigrate found failed migrations in ${databaseUrl}\nsecret detail`,
    });
    const { log, lines } = fakeLog();

    const error = await failure(migrate({ dir: "/w", databaseUrl, log }));

    expect(error.step).toBe("migrate");
    expect(error.why).toBe("Prisma reported P3009");
    const shown = [error.userMessage, error.why, error.fix].join("\n");
    expect(shown).not.toContain("FAKE-password");
    expect(shown).not.toContain("secret detail");
    expect(lines.join("\n")).not.toContain("secret detail");
    expect(error.cause).toBeUndefined();
  });

  it("says Prisma failed when the output has no code", async () => {
    runLocalBin.mockResolvedValue({ code: 1, output: "boom" });
    const error = await failure(
      migrate({ dir: "/w", databaseUrl, log: fakeLog().log }),
    );
    expect(error.why).toBe("Prisma failed");
  });

  it("passes the full output through the log, redacted, only with verbose", async () => {
    runLocalBin.mockResolvedValue({
      code: 1,
      output: `P1001 can't reach ${databaseUrl}\nmore detail`,
    });
    const { log, lines } = fakeLog();

    const error = await failure(
      migrate({ dir: "/w", databaseUrl, log, verbose: true }),
    );

    expect(error.why).toBe("Prisma reported P1001");
    expect(lines.join("\n")).toContain("more detail");
    const shown = [
      error.userMessage,
      error.why,
      error.fix,
      String(error.cause),
    ].join("\n");
    expect(shown).not.toContain("FAKE-password");
  });
});

describe("migrate database url", () => {
  it("never appears in the error even when Prisma echoes it", async () => {
    runLocalBin.mockResolvedValue({ code: 1, output: `P1000 ${databaseUrl}` });
    const error = await failure(
      migrate({ dir: "/w", databaseUrl, log: fakeLog().log, verbose: true }),
    );
    expect(JSON.stringify([error.message, error.why, error.fix])).not.toContain(
      "FAKE-password",
    );
  });
});

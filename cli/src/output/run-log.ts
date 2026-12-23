import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { redact } from "./redact.ts";

export type RunLog = {
  path: string;
  write(line: string): void;
  registerSecret(value: string): void;
  /** What `write` redacts, so the error printed on screen can be redacted the same way. */
  secrets: readonly string[];
};

/** Opens `<dir>/.botstack/logs/<timestamp>.log` (mode 0600); every line is redacted before it reaches disk. */
export function createRunLog(dir: string): RunLog {
  const logsDir = join(dir, ".botstack", "logs");
  mkdirSync(logsDir, { recursive: true });
  const path = join(
    logsDir,
    `${new Date().toISOString().replaceAll(":", "-")}.log`,
  );
  writeFileSync(path, "", { mode: 0o600, flag: "a" });
  const secrets: string[] = [];
  return {
    path,
    write(line) {
      appendFileSync(path, `${redact(line, secrets)}\n`);
    },
    registerSecret(value) {
      secrets.push(value);
    },
    secrets,
  };
}

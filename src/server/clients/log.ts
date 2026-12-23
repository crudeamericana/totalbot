import "server-only";

type LogFields = Record<string, string | number | boolean | null | undefined>;

const write = (
  level: "info" | "warn" | "error",
  message: string,
  fields: LogFields,
) =>
  JSON.stringify({ level, message, time: new Date().toISOString(), ...fields });

export const log = {
  error: (message: string, fields: LogFields = {}) =>
    console.error(write("error", message, fields)),
  warn: (message: string, fields: LogFields = {}) =>
    console.warn(write("warn", message, fields)),
  // `no-console` only allows warn and error, so info goes straight to stdout.
  info: (message: string, fields: LogFields = {}) =>
    process.stdout.write(`${write("info", message, fields)}\n`),
};

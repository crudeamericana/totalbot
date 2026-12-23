import "server-only";
import { redactSecrets } from "~/server/_utils/redact-secrets";
import { log } from "~/server/clients/log";

type LogArgument =
  string | number | boolean | bigint | null | undefined | object;

const textOf = (argument: LogArgument) => {
  if (argument instanceof Error) return `${argument.name}: ${argument.message}`;
  if (typeof argument !== "object" || argument === null)
    return String(argument);
  try {
    return JSON.stringify(argument);
  } catch {
    return "[unserializable]";
  }
};

const lineOf = (data: LogArgument[]) =>
  redactSecrets(data.map(textOf).join(" "));

/** Better Memory's logger: its lines can echo connection strings or keys, so each goes through redaction. */
export const memoryLogger = {
  debug: (...data: LogArgument[]) => log.info(lineOf(data)),
  info: (...data: LogArgument[]) => log.info(lineOf(data)),
  warn: (...data: LogArgument[]) => log.warn(lineOf(data)),
  error: (...data: LogArgument[]) => log.error(lineOf(data)),
};

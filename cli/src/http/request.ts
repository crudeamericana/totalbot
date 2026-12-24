import type { z } from "zod";
import { SetupError, type SetupStep } from "../errors.ts";
import { parseJson } from "./_utils/parse-json.ts";
import { sendThroughCli } from "../clis/send-through-cli.ts";
import { sendOnce } from "./_utils/send-once.ts";
import { services, type Service } from "./service.ts";

const defaultAttempts = 4;
const backoffMs = [500, 1000, 2000];
const defaultTimeoutMs = 15_000;

export type ServiceRequest<T> = {
  method: string;
  path: string;
  /** Extra request headers, such as Composio's `x-api-key`. */
  headers?: Record<string, string>;
  body?: object;
  /** Lets the Vercel CLI run a DELETE without asking, for setup removing the old channel variables. */
  confirmedDelete?: true;
  schema: z.ZodType<T>;
  step: SetupStep;
  timeoutMs?: number;
  /** "bytes" skips JSON parsing and hands the raw body to `schema`, for downloads. Default "json". */
  responseType?: "json" | "bytes";
  /** Called with the headers of the successful response, for callers that read scopes or timestamps from them. */
  onHeaders?: (headers: Headers) => void;
  /** Total tries, first one included. */
  attempts?: number;
};

/** Calls a service with a timeout (GitHub and Vercel through their CLIs, which hold the sign-ins) and bounded retries on network errors, 429 and 5xx. Other statuses throw HttpStatusError; exhausted retries throw a SetupError naming the service and its status page. */
export async function request<T>(
  service: Service,
  init: ServiceRequest<T>,
): Promise<T> {
  const { label, statusPage } = services[service];
  const timeoutMs = init.timeoutMs ?? defaultTimeoutMs;
  const attempts = init.attempts ?? defaultAttempts;

  async function tryFrom(attempt: number): Promise<T> {
    const outcome =
      service === "github" || service === "vercel"
        ? await sendThroughCli(service, init, timeoutMs)
        : await sendOnce(service, init, timeoutMs);

    if (outcome.kind === "ok") {
      init.onHeaders?.(outcome.headers);
      const parsed = init.schema.safeParse(
        typeof outcome.body === "string"
          ? parseJson(outcome.body)
          : outcome.body,
      );
      if (parsed.success) return parsed.data;
      throw new SetupError({
        step: init.step,
        userMessage: `${label} sent back something the setup didn't expect`,
        why: `The reply from ${label} did not have the shape ${label}'s documentation promises.`,
        fix: `This is often temporary. If it keeps happening, check ${statusPage} and report it at the Totalbot issues page.`,
        cause: parsed.error,
      });
    }
    if (!outcome.retryable) throw outcome.cause;
    if (attempt + 1 < attempts) {
      await new Promise((resolve) => setTimeout(resolve, backoffMs[attempt]));
      return tryFrom(attempt + 1);
    }
    throw new SetupError({
      step: init.step,
      userMessage: `Could not reach ${label}`,
      why: outcome.timedOut
        ? `${label} didn't answer in ${timeoutMs / 1000} seconds, after ${attempts} tries.`
        : `${label} did not give a working answer after ${attempts} tries.`,
      fix: `Check your internet connection and ${statusPage}.`,
      cause: outcome.cause,
    });
  }

  return tryFrom(0);
}

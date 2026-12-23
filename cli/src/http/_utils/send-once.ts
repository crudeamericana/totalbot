import { HttpStatusError } from "../errors.ts";
import { services, type Service } from "../service.ts";
import type { ServiceRequest } from "../request.ts";

export type SendOutcome =
  | { kind: "ok"; body: string | Uint8Array; headers: Headers }
  | { kind: "failed"; cause: Error; timedOut: boolean; retryable: boolean };

/** One attempt: never throws; says whether the failure is worth another try. */
export async function sendOnce(
  service: Service,
  init: Pick<
    ServiceRequest<never>,
    "method" | "path" | "headers" | "body" | "timeoutMs" | "responseType"
  >,
  timeoutMs: number,
): Promise<SendOutcome> {
  const response = await fetch(`${services[service].baseUrl}${init.path}`, {
    method: init.method,
    headers: {
      Accept: "application/json",
      "User-Agent": "create-botstack",
      ...(init.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((cause: unknown) => cause);
  if (!(response instanceof Response)) {
    const cause =
      response instanceof Error ? response : new Error("fetch failed");
    return {
      kind: "failed",
      cause,
      timedOut: cause.name === "TimeoutError",
      retryable: true,
    };
  }
  const wantsBytes = response.ok && init.responseType === "bytes";
  const body = await (
    wantsBytes
      ? response.arrayBuffer().then((buffer) => new Uint8Array(buffer))
      : response.text()
  ).catch((cause: unknown) => cause);
  if (typeof body !== "string" && !(body instanceof Uint8Array)) {
    const cause = body instanceof Error ? body : new Error("body read failed");
    return {
      kind: "failed",
      cause,
      timedOut: cause.name === "TimeoutError",
      retryable: true,
    };
  }
  if (response.ok) return { kind: "ok", body, headers: response.headers };
  return {
    kind: "failed",
    cause: new HttpStatusError({
      status: response.status,
      body: typeof body === "string" ? body : "",
    }),
    timedOut: false,
    retryable: response.status === 429 || response.status >= 500,
  };
}

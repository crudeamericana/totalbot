import { HttpStatusError } from "../http/errors.ts";
import type { SendOutcome } from "../http/_utils/send-once.ts";
import type { ServiceRequest } from "../http/request.ts";
import { locateGh } from "./gh/locate-gh.ts";
import { realMachine, type Machine } from "./machine.ts";
import { parseHttpResponse } from "./parse-http-response.ts";
import { vercelCommand } from "./vercel/vercel-command.ts";

type Init = Pick<
  ServiceRequest<never>,
  "method" | "path" | "headers" | "body" | "responseType" | "confirmedDelete"
>;

// `vercel api` prints only "Error: <message> (<status>)" for a failed call.
const vercelError = /Error: ([\s\S]*?) \((\d{3})\)\s*$/;

async function commandFor(service: "github" | "vercel", machine: Machine) {
  if (service === "vercel") return vercelCommand();
  const gh = await locateGh(machine);
  return gh === undefined ? undefined : { command: gh, prefix: [] };
}

/** One GitHub or Vercel API call through `gh api` or `vercel api`, which hold the sign-in, so this CLI never sees a token. */
export async function sendThroughCli(
  service: "github" | "vercel",
  init: Init,
  timeoutMs: number,
  machine: Machine = realMachine,
): Promise<SendOutcome> {
  const tool = await commandFor(service, machine);
  if (tool === undefined)
    return {
      kind: "failed",
      cause: new Error("gh not found"),
      timedOut: false,
      retryable: false,
    };
  const headers = Object.entries(init.headers ?? {}).flatMap(
    ([name, value]) => ["-H", `${name}: ${value}`],
  );
  const body = init.body === undefined ? [] : ["--input", "-"];
  const args =
    service === "github"
      ? [
          "api",
          "-i",
          "--method",
          init.method,
          init.path,
          "-H",
          "Accept: application/json",
          ...headers,
          ...body,
        ]
      : [
          "api",
          init.path,
          "-X",
          init.method,
          "-i",
          "--raw",
          "--non-interactive",
          ...headers,
          ...body,
          ...(init.confirmedDelete === true
            ? ["--dangerously-skip-permissions"]
            : []),
        ];
  const result = await machine.run(tool.command, [...tool.prefix, ...args], {
    stdin: init.body === undefined ? undefined : JSON.stringify(init.body),
    timeoutMs,
  });
  if (result.code === 124)
    return {
      kind: "failed",
      cause: new Error(result.stderr),
      timedOut: true,
      retryable: true,
    };
  const response = parseHttpResponse(result.stdout);
  const failure =
    service === "vercel" && response === undefined
      ? vercelError.exec(result.stderr)
      : null;
  const status = response?.status ?? Number(failure?.[2] ?? 0);
  if (status === 0)
    return {
      kind: "failed",
      cause: new Error(result.stderr.trim()),
      timedOut: false,
      retryable: true,
    };
  if (response !== undefined && status < 300)
    return {
      kind: "ok",
      body:
        init.responseType === "bytes"
          ? new Uint8Array(response.body)
          : response.body.toString(),
      headers: response.headers,
    };
  return {
    kind: "failed",
    cause: new HttpStatusError({
      status,
      body: response?.body.toString() ?? failure?.[1] ?? "",
    }),
    timedOut: false,
    retryable: status === 429 || status >= 500,
  };
}

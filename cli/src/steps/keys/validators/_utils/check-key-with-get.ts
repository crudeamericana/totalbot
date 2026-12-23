import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import { HttpStatusError } from "../../../../http/errors.ts";
import { request } from "../../../../http/request.ts";
import { services, type Service } from "../../../../http/service.ts";
import type { KeyVerdict } from "../../key-spec.ts";

/** One GET with the key: 200 means it works, 401 or 403 means it doesn't. Anything else is a SetupError, never "ok". */
export async function checkKeyWithGet(input: {
  service: Service;
  path: string;
  headers: Record<string, string>;
}): Promise<KeyVerdict> {
  const { label, statusPage } = services[input.service];
  return request(input.service, {
    method: "GET",
    path: input.path,
    headers: input.headers,
    schema: z.unknown(),
    step: "keys",
    attempts: 3,
  }).then(
    (): KeyVerdict => ({ ok: true }),
    (error: Error): KeyVerdict => {
      if (
        error instanceof HttpStatusError &&
        (error.status === 401 || error.status === 403)
      )
        return { ok: false, why: `${label} didn't accept this key` };
      if (!(error instanceof HttpStatusError)) throw error;
      throw new SetupError({
        step: "keys",
        userMessage: `${label} could not check the API key`,
        why: `${label} answered the key check with status ${error.status}.`,
        fix: `Check ${statusPage}.`,
        cause: error,
      });
    },
  );
}

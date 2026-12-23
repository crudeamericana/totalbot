import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SetupError, type SetupStep } from "../../../../errors.ts";
import { parseJson } from "../../../../http/_utils/parse-json.ts";
import { HttpStatusError } from "../../../../http/errors.ts";
import { request } from "../../../../http/request.ts";
import { PhotonApiError } from "./errors.ts";
import { photonVersion } from "./photon-version.ts";

/** Hands out a live Photon access token for each call, so a long wait can refresh it. */
export type PhotonToken = () => Promise<string>;

const problemSchema = z.looseObject({
  code: z.string().optional(),
  title: z.string().optional(),
  detail: z.string().optional(),
  operationId: z.string().optional(),
});

/**
 * One call to Photon's API as the signed-in account. A POST carries an Idempotency-Key, so the shared retries never make a thing twice.
 * A refusal is a SetupError holding Photon's problem title and detail, with a PhotonApiError (its code and status) as the cause.
 */
export async function callPhoton<T>(input: {
  token: PhotonToken;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  body?: object;
  schema: z.ZodType<T>;
  step: SetupStep;
}): Promise<T> {
  const token = await input.token();
  return request("photon", {
    method: input.method,
    path: input.path,
    headers: {
      Authorization: `Bearer ${token}`,
      "Photon-Version": photonVersion,
      ...(input.method === "POST" ? { "Idempotency-Key": randomUUID() } : {}),
    },
    body: input.body,
    schema: input.schema,
    step: input.step,
  }).catch((error: Error) => {
    if (!(error instanceof HttpStatusError)) throw error;
    const problem = problemSchema.safeParse(parseJson(error.body)).data;
    const cause = new PhotonApiError({
      method: input.method,
      path: input.path,
      status: error.status,
      photonCode: problem?.code,
      operationId: problem?.operationId,
    });
    if (error.status === 401)
      throw new SetupError({
        step: input.step,
        userMessage: "Photon didn't accept the sign-in",
        why: "Photon answered with status 401: the sign-in has expired or PHOTON_API_TOKEN isn't a live Photon key.",
        fix: "If PHOTON_API_TOKEN is set, replace it with a live Photon account service key; otherwise run setup again and sign in.",
        nextCommand: "resume",
        cause,
      });
    const said = [problem?.title, problem?.detail]
      .filter((part) => part !== undefined)
      .join(" ");
    throw new SetupError({
      step: input.step,
      userMessage: "Photon couldn't finish that step",
      why:
        said === ""
          ? `Photon answered with status ${error.status}.`
          : `Photon said: ${said}`,
      fix: "Fix what Photon describes, then run setup again; it picks up where it stopped.",
      nextCommand: "resume",
      cause,
    });
  });
}

import { z } from "zod";
import { SetupError, type SetupStep } from "../../../../errors.ts";
import { parseJson } from "../../../../http/_utils/parse-json.ts";
import { HttpStatusError } from "../../../../http/errors.ts";
import { request } from "../../../../http/request.ts";
import { photonGrantSchema, type PhotonGrant } from "./photon-grant-schema.ts";
import { photonVersion } from "./photon-version.ts";
import { waitMs } from "./wait-ms.ts";

const oauthErrorSchema = z.looseObject({ error: z.string() });
const slowDownMs = 5000;
const again = "Run setup again and approve the code in your browser.";

/** Asks Photon for the device code's token every `interval` seconds (5 more after each `slow_down`, RFC 8628) until the person approves it, declines it or it expires. */
export async function pollPhotonDeviceToken(input: {
  deviceCode: string;
  intervalSeconds: number;
  expiresInSeconds: number;
  step: SetupStep;
}): Promise<PhotonGrant> {
  const { step } = input;
  const expiresInMs = input.expiresInSeconds * 1000;
  const expired = new SetupError({
    step,
    userMessage: "The Photon sign-in code expired",
    why: `Nobody approved it within ${Math.round(input.expiresInSeconds / 60)} minutes.`,
    fix: again,
  });
  async function poll(intervalMs: number, waitedMs: number) {
    if (waitedMs >= expiresInMs) throw expired;
    await waitMs(intervalMs);
    const answer = await request("photon", {
      method: "POST",
      path: "/v1/auth/device/token",
      headers: { "Photon-Version": photonVersion },
      body: {
        device_code: input.deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      },
      schema: photonGrantSchema,
      step,
    }).catch((error: Error) => {
      if (!(error instanceof HttpStatusError)) throw error;
      const code = oauthErrorSchema.safeParse(parseJson(error.body)).data
        ?.error;
      if (code === "authorization_pending") return intervalMs;
      if (code === "slow_down") return intervalMs + slowDownMs;
      if (code === "expired_token") throw expired;
      throw new SetupError({
        step,
        userMessage:
          code === "access_denied"
            ? "Photon sign-in was declined"
            : "Photon sign-in didn't finish",
        why:
          code === "access_denied"
            ? "The code was declined in the browser."
            : `Photon refused the sign-in with status ${error.status}.`,
        fix: again,
        cause: error,
      });
    });
    if (typeof answer !== "number") return answer;
    return poll(answer, waitedMs + intervalMs);
  }
  return poll(input.intervalSeconds * 1000, 0);
}

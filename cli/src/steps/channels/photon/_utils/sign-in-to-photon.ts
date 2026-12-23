import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import { request } from "../../../../http/request.ts";
import { openBrowser } from "../../../../output/open-browser.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import type { PhotonGrant } from "./photon-grant-schema.ts";
import { photonVersion } from "./photon-version.ts";
import { pollPhotonDeviceToken } from "./poll-photon-device-token.ts";

const deviceCodeSchema = z.looseObject({
  device_code: z.string(),
  expires_in: z.number(),
  interval: z.number(),
  user_code: z.string(),
  verification_uri_complete: z.string(),
});

export type PhotonSignInContext = Pick<
  ChannelContext,
  "env" | "yes" | "machine" | "log" | "open"
>;

/** Photon's device sign-in: shows and opens the approval link, then waits for the person to approve it. The tokens stay in memory and are registered as secrets. */
export async function signInToPhoton(
  ctx: PhotonSignInContext,
): Promise<PhotonGrant> {
  if (ctx.yes && ctx.machine.isTerminal !== true)
    throw new SetupError({
      step: "channels",
      userMessage: "You're not signed in to Photon",
      why: "Setup is running with --yes and no terminal, so nobody is there to approve the Photon sign-in in a browser.",
      fix: "Set PHOTON_API_TOKEN to a Photon account service key, or run setup in a terminal.",
      nextCommand: "resume",
    });
  const device = await request("photon", {
    method: "POST",
    path: "/v1/auth/device/code",
    headers: { "Photon-Version": photonVersion },
    body: {},
    schema: deviceCodeSchema,
    step: "channels",
  });
  ctx.log.registerSecret(device.device_code);
  ctx.log.info(
    `Sign in to Photon: open the link below and approve the code ${device.user_code}.`,
  );
  ctx.log.info(device.verification_uri_complete);
  (ctx.open ?? openBrowser)(device.verification_uri_complete);
  ctx.log.info("Waiting for you to approve it in the browser.");
  const grant = await pollPhotonDeviceToken({
    deviceCode: device.device_code,
    intervalSeconds: device.interval,
    expiresInSeconds: device.expires_in,
    step: "channels",
  });
  ctx.log.registerSecret(grant.accessToken);
  if (grant.refreshToken !== undefined)
    ctx.log.registerSecret(grant.refreshToken);
  ctx.log.info(
    grant.email === undefined
      ? "✓ Signed in to Photon"
      : `✓ Signed in to Photon as ${grant.email}`,
  );
  return grant;
}

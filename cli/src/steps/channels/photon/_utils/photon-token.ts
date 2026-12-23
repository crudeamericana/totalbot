import type { PhotonToken } from "./call-photon.ts";
import type { PhotonGrant } from "./photon-grant-schema.ts";
import { refreshPhotonGrant } from "./refresh-photon-grant.ts";
import {
  signInToPhoton,
  type PhotonSignInContext,
} from "./sign-in-to-photon.ts";

/** One sign-in per run: a run's steps share one `env` object, so it keys the grant, which lives only in memory. */
const grants = new WeakMap<object, Promise<PhotonGrant>>();
const refreshBeforeMs = 60_000;

/**
 * The run's Photon token: PHOTON_API_TOKEN when set, else the device sign-in's access token, signed in on first use and refreshed a minute before it expires.
 * A failed sign-in is forgotten, so the next call asks again.
 */
export function photonToken(ctx: PhotonSignInContext): PhotonToken {
  return async () => {
    const fromEnv = ctx.env.PHOTON_API_TOKEN?.trim() ?? "";
    if (fromEnv !== "") {
      ctx.log.registerSecret(fromEnv);
      return fromEnv;
    }
    const remember = (grant: Promise<PhotonGrant>) => {
      grants.set(ctx.env, grant);
      grant.catch(() => {
        if (grants.get(ctx.env) === grant) grants.delete(ctx.env);
      });
      return grant;
    };
    const grant = await (grants.get(ctx.env) ?? remember(signInToPhoton(ctx)));
    if (
      grant.refreshToken === undefined ||
      Date.now() < grant.expiresAt - refreshBeforeMs
    )
      return grant.accessToken;
    return (await remember(refreshPhotonGrant(grant.refreshToken, ctx.log)))
      .accessToken;
  };
}

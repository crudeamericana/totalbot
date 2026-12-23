import { PhotonApiError } from "./errors.ts";

/** Photon's error code behind a SetupError from `callPhoton` (`NOT_FOUND` for a bare 404), or undefined for any other failure. */
export function photonErrorCode(error: Error): string | undefined {
  if (!(error.cause instanceof PhotonApiError)) return undefined;
  return (
    error.cause.photonCode ??
    (error.cause.status === 404 ? "NOT_FOUND" : undefined)
  );
}

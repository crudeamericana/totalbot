/** Photon's problem code and HTTP status behind a failed API call, kept on the SetupError's cause so callers can branch on them (a project that is gone). Not user-facing copy. */
export class PhotonApiError extends Error {
  readonly _tag = "PhotonApiError";
  override readonly name = "PhotonApiError";
  readonly status: number;
  readonly photonCode: string | undefined;
  /** The operation a refusal names, such as the Telegram bot setup already in progress. */
  readonly operationId: string | undefined;

  constructor(details: {
    method: string;
    path: string;
    status: number;
    photonCode: string | undefined;
    operationId: string | undefined;
  }) {
    super(
      `Photon ${details.method} ${details.path.split("?")[0]} failed with ${details.status} ${details.photonCode ?? "no code"}`,
    );
    this.status = details.status;
    this.photonCode = details.photonCode;
    this.operationId = details.operationId;
  }
}

import "server-only";
import { BotstackError } from "~/server/errors";

export class PhotonNotConfiguredError extends BotstackError {
  readonly _tag = "PhotonNotConfiguredError";
  readonly trpcCode = "PRECONDITION_FAILED";
  readonly userMessage =
    "iMessage and Telegram aren't set up for this app yet. Run python setup.py again from your downloaded Totalbot folder to set them up.";

  constructor(missing: string) {
    super(`${missing} is not set`);
  }
}

/** `code` is Photon's problem code (for example `ASSIGNMENT_EXISTS`); `status` is null when Photon wasn't reached. */
export class PhotonRequestError extends BotstackError {
  readonly _tag = "PhotonRequestError";
  readonly trpcCode = "BAD_GATEWAY";
  readonly userMessage = "Couldn't reach Photon. Try again in a minute.";
  readonly status: number | null;
  readonly code: string | null;

  constructor(input: {
    path: string;
    status: number | null;
    code: string | null;
  }) {
    super(
      `photon ${input.path} failed with ${input.status ?? "no response"}${input.code ? ` (${input.code})` : ""}`,
    );
    this.status = input.status;
    this.code = input.code;
  }
}

export class PhotonCapacityError extends BotstackError {
  readonly _tag = "PhotonCapacityError";
  readonly trpcCode = "CONFLICT";
  readonly userMessage =
    "This bot has reached its limit of 25 iMessage numbers.";

  constructor() {
    super("photon shared line cap exceeded");
  }
}

/** A service answered with a status the caller must interpret; `body` is the raw response text and never goes in user-facing copy. */
export class HttpStatusError extends Error {
  readonly _tag = "HttpStatusError";
  override readonly name = "HttpStatusError";
  readonly status: number;
  readonly body: string;

  constructor(details: { status: number; body: string }) {
    super(`HTTP ${details.status}`);
    this.status = details.status;
    this.body = details.body;
  }
}

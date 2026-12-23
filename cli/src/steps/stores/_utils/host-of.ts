/** The host of a connection URL for error copy, so the password is never printed. */
export function hostOf(url: string): string {
  return URL.canParse(url) ? new URL(url).host : "the server in the URL";
}

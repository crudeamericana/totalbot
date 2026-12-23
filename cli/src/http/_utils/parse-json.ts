/** Returns undefined for an empty or malformed body so the caller's schema rejects it. */
export function parseJson(text: string): object | undefined {
  try {
    return text === "" ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

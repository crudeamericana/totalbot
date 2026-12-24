/** Local-only storage URLs must not carry driver-specific transport overrides.
 * PostgreSQL drivers can use a query parameter instead of the parsed authority.
 * @param {unknown} value
 */
export function isLocalStoreUrl(value) {
  if (
    typeof value !== "string" ||
    /[?#\s]/.test(value) ||
    [...value].some((char) => char.charCodeAt(0) < 32)
  )
    return false;
  try {
    const url = new URL(value);
    return (
      ["postgres:", "postgresql:", "redis:", "rediss:"].includes(
        url.protocol,
      ) && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

import "server-only";

/** Better Memory's id encoding for storage paths: anything outside a-z, 0-9, `_` and `-` becomes `~xx` per UTF-8 byte. */
export const encodeMemoryId = (id: string) =>
  id.replaceAll(/[^a-z0-9_-]/gu, (char) =>
    [...new TextEncoder().encode(char)]
      .map((byte) => `~${byte.toString(16).padStart(2, "0")}`)
      .join(""),
  );

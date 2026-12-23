import "server-only";
/** The key that makes "Chef" and "chef" the same name: trimmed and lowercased with no locale rules. */
export const toNameKey = (name: string) => name.trim().toLowerCase();

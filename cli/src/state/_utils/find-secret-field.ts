const secretName = /key|token|secret|password/i;

/** Returns the first field name, at any depth, that looks like it holds a secret. */
export function findSecretField(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  for (const [name, child] of Object.entries(value)) {
    if (secretName.test(name)) return name;
    const nested = findSecretField(child);
    if (nested !== undefined) return nested;
  }
  return undefined;
}

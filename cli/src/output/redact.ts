const tokenPatterns = [
  /github_pat_[A-Za-z0-9_]+/g,
  /gh[pousr]_[A-Za-z0-9]+/g,
  /uak_[A-Za-z0-9_-]+/g,
  /vcp_[A-Za-z0-9_-]+/g,
];

/** Masks registered secrets and known token shapes so logs and output never hold them. */
export function redact(text: string, secrets: readonly string[]): string {
  const byLength = secrets
    .filter((secret) => secret.length > 0)
    .sort((a, b) => b.length - a.length);
  const withoutSecrets = byLength.reduce(
    (current, secret) => current.replaceAll(secret, "[redacted]"),
    text,
  );
  const withoutTokens = tokenPatterns.reduce(
    (current, pattern) => current.replace(pattern, "[redacted]"),
    withoutSecrets,
  );
  return withoutTokens
    .replace(/((?:postgres(?:ql)?|rediss?):\/\/)[^@\s/]+@/g, "$1[redacted]@")
    .replace(/([?&]password=)[^&\s]+/g, "$1[redacted]");
}

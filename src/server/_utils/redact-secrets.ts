import "server-only";

// Common credential shapes that provider errors and stacks can echo back, plus the bearer parts of
// live-view and connect URLs: secret-named query values and id-like path segments. Repeats are
// bounded ({0,31}, {0,64}) where a pattern can start at many points of one run, to stay linear.
const secretPatterns: ReadonlyArray<[RegExp, string]> = [
  [/\b(sk|uak|ck|lk)[-_][A-Za-z0-9_-]+/g, "$1-[redacted]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]"],
  [/\b([a-z][a-z0-9+.-]{0,31}:\/\/)[^\s/:@]+(:[^\s/@]*)?@/gi, "$1[redacted]@"],
  [
    /([?&][\w.-]{0,64}(?:pass|token|key|secret|sig|auth|code|session|jwt|wss)[\w.-]{0,64}=)[^&#\s]+/gi,
    "$1[redacted]",
  ],
  [
    /\/(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{12,}(?=[/?#&\s"']|$)/g,
    "/[redacted]",
  ],
  [/\b[0-9a-f]{32,}\b/gi, "[redacted]"],
];

// Matched whole, then checked for a digit and a letter: lookaheads here rescanned each run from every position.
const longToken = /[A-Za-z0-9+_-]{32,}={0,2}/g;

/** Hides secret-looking substrings before text is logged. */
export const redactSecrets = (text: string) =>
  secretPatterns
    .reduce(
      (redacted, [pattern, replacement]) =>
        redacted.replace(pattern, replacement),
      text,
    )
    .replace(longToken, (token) =>
      /\d/.test(token) && /[A-Za-z]/.test(token) ? "[redacted]" : token,
    );

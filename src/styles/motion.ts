/** Motion tokens: every transition reads these, never literals. Durations are in seconds. */
export const motion = {
  ease: [0.22, 1, 0.36, 1],
  fast: 0.18,
  base: 0.24,
  slow: 0.32,
  stagger: 0.05,
} as const;

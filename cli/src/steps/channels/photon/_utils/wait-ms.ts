/** Waits between polls of Photon; its own module so tests replace it and never sleep. */
export function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

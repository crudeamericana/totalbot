/** Calls `attempt` every `intervalMs` until it returns a value or `timeoutMs` passes; undefined means it timed out. */
export async function pollUntil<T>(
  attempt: () => Promise<T | undefined>,
  options: { intervalMs: number; timeoutMs: number },
): Promise<T | undefined> {
  const deadline = Date.now() + options.timeoutMs;
  async function next(): Promise<T | undefined> {
    const found = await attempt();
    if (found !== undefined) return found;
    if (Date.now() + options.intervalMs > deadline) return undefined;
    await new Promise((resolve) => setTimeout(resolve, options.intervalMs));
    return next();
  }
  return next();
}

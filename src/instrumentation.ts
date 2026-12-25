export async function register() {
  // Next.js statically selects the runtime-specific instrumentation bundle.
  // oxlint-disable-next-line botstack(no-process-env)
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("~/env");
    if (env.ZIPBOT_LOCAL_WEB_ONLY !== "1" || env.VERCEL) return;
    const { startLocalScheduler } =
      await import("~/server/routines/local-scheduler-entry");
    startLocalScheduler();
  }
}

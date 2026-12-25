export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.ZIPBOT_LOCAL_WEB_ONLY === "1" &&
    !process.env.VERCEL
  ) {
    const { startLocalScheduler } =
      await import("~/server/routines/local-scheduler-entry");
    startLocalScheduler();
  }
}

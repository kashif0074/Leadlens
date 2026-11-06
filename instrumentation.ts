export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBackgroundFollowUpScheduler } = await import("@/lib/scheduler");
    startBackgroundFollowUpScheduler();
  }
}

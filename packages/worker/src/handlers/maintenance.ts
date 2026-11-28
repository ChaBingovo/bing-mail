import type { Env } from "../env";
import { logInfo, logWarn } from "../log";
import { reapAbandonedMessages } from "./queue";

/**
 * Cron entry point. Mail is never expired by age: it is only removed when the
 * user deletes it (or the mailbox). The cron only surfaces abandoned PENDING rows.
 * Never throws, so a failed sweep cannot fail the scheduled event.
 *
 * The queue consumer reaps opportunistically, but only when a delivery arrives;
 * running it from the cron guarantees a stuck row is surfaced as FAILED even if
 * the queue goes quiet.
 */
export async function handleScheduled(env: Env) {
  try {
    const reaped = await reapAbandonedMessages(env);
    if (reaped > 0) logInfo({ event: "maintenance_reaped", status: "SUCCESS", attempt: reaped });
    return reaped;
  } catch (err) {
    logWarn({
      event: "maintenance_reap_failed",
      status: "FAILED",
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

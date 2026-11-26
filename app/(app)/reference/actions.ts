"use server";

import { revalidatePath } from "next/cache";

import { checkManual, syncAllDocuments } from "@/lib/drive-sync";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireAdmin, requireOperator } from "@/lib/session";
import { invalidateSyncSummary } from "@/lib/sync";

export type SyncNowResult = { ok: true; summary: string } | { ok: false; error: string };

/**
 * "Sync now", for the chair who has just edited the Manual and does not want to
 * wait for tomorrow's cron.
 *
 * ADMIN only, rate limited per operator, and single-flight through the same
 * lock the cron uses — so pressing it while the cron runs is refused rather
 * than doubling the writes.
 */
export async function syncNow(): Promise<SyncNowResult> {
  const user = await requireAdmin();

  const limit = await consumeRateLimit({
    key: `drive-sync:manual:${user.id}`,
    limit: 5,
    windowSeconds: 10 * 60,
  });
  if (!limit.allowed) {
    return {
      ok: false,
      error: "Synced several times in the last few minutes. Wait a little.",
    };
  }

  const outcome = await syncAllDocuments();
  // A press is a fresh comparison, whatever the fingerprint says.
  await invalidateSyncSummary();
  if (outcome.status === "busy") {
    return {
      ok: false,
      error: "A sync is already running. Refresh in a minute to see it land.",
    };
  }

  revalidatePath("/reference", "layout");

  if (outcome.failed.length > 0) {
    // Still ok: the documents that worked were saved, and each failure's
    // sentence is on its own row below. Reported, not hidden.
    return {
      ok: true,
      summary: `${outcome.failed.length} of ${outcome.failed.length + outcome.updated.length + outcome.unchanged.length} could not be synced — their previous copies are still shown.`,
    };
  }

  return {
    ok: true,
    summary:
      outcome.updated.length === 0
        ? "Everything was already current."
        : `${outcome.updated.length} updated from Drive.`,
  };
}

export type ManualCheckResult = Awaited<ReturnType<typeof checkManual>>;

/**
 * Asked by the ideas board, Sync review and the handover once they have
 * rendered: has the Manual changed in Drive? At most once every five minutes
 * for everyone; syncs only when it did. Any operator may ask: it only reads
 * Drive, and it writes what the next scheduled sync would.
 */
export async function checkManualAction(): Promise<ManualCheckResult> {
  await requireOperator();
  const result = await checkManual();
  if (result.status === "updated") revalidatePath("/", "layout");
  return result;
}

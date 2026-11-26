/*
 * When opening a page asks Drive about the Manual. Pure, so `npm run
 * check:ideas` can hold both rules. The ideas board, Sync review and the
 * handover check on open, in the background: at most once every five minutes,
 * and the export (and the board's reconcile) only when Drive says the Manual
 * changed since the copy the app holds.
 */

export const CHECK_EVERY_MS = 5 * 60 * 1000;

/** Whether a page may ask Drive now: never asked, or not in the last five minutes. */
export function shouldCheck(lastCheckedAt: Date | null, now: Date) {
  return lastCheckedAt === null || now.getTime() - lastCheckedAt.getTime() >= CHECK_EVERY_MS;
}

/**
 * Whether Drive's copy differs from the one the app holds, by Drive's modified
 * time: the one question asked before any export. No stored copy, or no time
 * to compare, counts as changed.
 */
export function driveChanged(stored: { hasContent: boolean; driveModifiedAt: Date | null } | null, modifiedTime: Date | null) {
  if (!stored?.hasContent || !stored.driveModifiedAt || !modifiedTime) return true;
  return stored.driveModifiedAt.getTime() !== modifiedTime.getTime();
}

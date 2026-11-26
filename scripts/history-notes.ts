/**
 * The data-quality flags on the imported 2025-26 history, shared by
 * `import-history` and `repair-quality-flags` so the two cannot word them apart.
 */
import type { MetricKey } from "@/lib/db/schema";

/** Everything derived from an approval decision. Invites are summed from headcounts and unaffected. */
const APPROVAL_DERIVED: MetricKey[] = ["approvedGuests", "approvedRevenue", "ratio", "approvalRate", "automationRate"];

/**
 * Masquerade's tab was made by duplicating Halloween Night's, so its column is Halloween Night's
 * decisions: meaningless for Masquerade (settled 2026-09-24).
 */
export const COPIED_COLUMN_NOTE =
  "Masquerade's tab was made by duplicating Halloween Night's, so its approval column is Halloween Night's. Everything derived from an approval decision is unreliable for Masquerade. Invites are unaffected.";

/**
 * Halloween Night's column is genuine, but "approved" was counted two ways: the sheet's
 * summary formula counted rows marked M, A **or R**, the app counts A and M.
 * What R meant was never recorded and will not be recovered, so the app's
 * reading stands — R is not approved, in every import (settled 2026-09-25).
 * The note is permanent and informational: it names no affected figures, so
 * nothing about Halloween Night is flagged or left out of a total.
 */
export const HALLOWEEN_NOTE =
  "7 rows are marked R, whose meaning wasn't recorded. The app counts A and M only: 186 approved, $1,580. The summary sheet also counted R: 202 approved, $1,680.";

export const HISTORY_FLAGS: Record<string, { note: string; affects: MetricKey[] }> = {
  Masquerade: { note: COPIED_COLUMN_NOTE, affects: APPROVAL_DERIVED },
  "Halloween Night": { note: HALLOWEEN_NOTE, affects: [] },
};

/*
 * Which standards can be edited in the app. Mirrored ones are kept in sync
 * with their document by the engine; app-owned ones are the working copy, with
 * the Manual as the written record. Anything else is refused. Pure.
 */

export const COVERED = ["job-posts", "calendar", "beverage", "tariff"] as const;

/** The app holds the working copy; each change is recorded in the Manual and its Change Log. */
export const OWNED_KEYS = ["runway", "pre-doors", "risk-calls", "shifts", "summer-checklist", "handover"] as const;

export function editableStandard(dataset: string): { ok: true } | { ok: false; reason: string } {
  if ((COVERED as readonly string[]).includes(dataset) || (OWNED_KEYS as readonly string[]).includes(dataset)) return { ok: true };
  return { ok: false, reason: "No such standard." };
}

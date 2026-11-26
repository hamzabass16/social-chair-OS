/*
 * The tour's version. **Bump it whenever the tour itself changes materially**:
 * a screen added, removed or rewritten so the model it teaches is different.
 * Anyone who finished or skipped an older version then gets the current tour
 * once, instead of the returning chair's list of what changed. A wording fix
 * is not a new version.
 *
 * 1: the first six screens. 2: the seven screens of the model, with the guide.
 */
export const TOUR_VERSION = 2;

/** The version an operator has seen: none before a first sign-in; the first tour for anyone onboarded before versions were kept. */
export function seenTourVersion(row: { onboardedAt: Date | null; tourVersion: number | null } | null) {
  if (!row?.onboardedAt) return 0;
  return row.tourVersion ?? 1;
}

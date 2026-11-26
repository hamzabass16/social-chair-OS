/**
 * Event planning helpers with **no database import**, so a client component can
 * use them. lib/events.ts reaches the database and is server-only; the wizard
 * needs these three at render time in the browser.
 */
import { differenceInCalendarDays, parseISO } from "date-fns";

import type { EventType } from "@/lib/db/schema";
import { BULK_SPIRIT_LEAD_DAYS, houseDaysUntil } from "@/lib/timeline";

/**
 * The bulk spirit order takes about two weeks, so an event created inside that
 * window has already missed it. Parties only: darties have no T−14 and no bulk
 * order in their runway.
 */
export function bulkSpiritWindowClosed(date: string, type: EventType) {
  if (type !== "PARTY") return false;
  const days = houseDaysUntil(date);
  return days < BULK_SPIRIT_LEAD_DAYS;
}

/**
 * Past events ranked by how close they fall to a proposed date, so the wizard
 * can show the nearest comparables rather than an exact-slot match that is
 * usually empty. Returns the closest few, each with its distance.
 */
export function nearestComparableEvents<
  T extends { date: string; termId: string },
>(candidates: T[], date: string, excludeTermId: string, limit = 3) {
  const target = parseISO(date);
  return candidates
    .filter((candidate) => candidate.termId !== excludeTermId)
    .map((candidate) => ({
      event: candidate,
      daysApart: Math.abs(
        differenceInCalendarDays(parseISO(candidate.date), target),
      ),
      isEarlier: parseISO(candidate.date) < target,
    }))
    .sort((a, b) => a.daysApart - b.daysApart)
    .slice(0, limit);
}

/** "6 weeks earlier", "3 days later" — how far a comparable sits from a date. */
export function describeDistance(daysApart: number, isEarlier: boolean) {
  const direction = isEarlier ? "earlier" : "later";
  if (daysApart === 0) return "same date";
  if (daysApart < 14) return `${daysApart} day${daysApart === 1 ? "" : "s"} ${direction}`;
  const weeks = Math.round(daysApart / 7);
  if (weeks < 9) return `${weeks} weeks ${direction}`;
  const months = Math.round(daysApart / 30);
  return `${months} month${months === 1 ? "" : "s"} ${direction}`;
}

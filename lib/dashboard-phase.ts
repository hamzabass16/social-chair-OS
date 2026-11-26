import { offsetLabel } from "@/lib/timeline";

/*
 * What the dashboard shows, and when. Pure: dates are house-day strings
 * ("yyyy-MM-dd") in and out, so `npm run check:time` runs it under every zone.
 *
 * **A card appears only when the runway makes it matter.** Stock and gear from
 * T−14, the guest list from T−7, the roster from T−2, readiness on the night.
 * The calendar that draws the runways is `lib/calendar.ts`.
 */

export function phaseFor(daysUntil: number | null) {
  const within = (from: number) => daysUntil !== null && daysUntil >= 0 && daysUntil <= from;
  return {
    /** "T−6" — where today sits against the event. */
    tLabel: daysUntil === null ? null : offsetLabel(-daysUntil),
    stock: within(14),
    guests: within(7),
    roster: within(2),
    night: daysUntil === 0,
  };
}

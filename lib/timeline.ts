import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";

/**
 * The IANA time zone the house runs on. Every "today", run-sheet time and
 * T-date is counted here, never in the server's UTC.
 */
export const HOUSE_TIME_ZONE = process.env.NEXT_PUBLIC_HOUSE_TIME_ZONE?.trim() || "America/New_York";

/**
 * A run-sheet time before 06:00 belongs to the following calendar day. A
 * party's 12:45 AM last call is the same working night as its 10:00 PM doors,
 * so it stays at dayOffset 0 and rolls over here instead.
 */
const NEXT_DAY_BEFORE_HOUR = 6;

/**
 * An instant, as a time at the house. A timestamp is shown at the house time
 * wherever it is read: rendered in the viewer's own zone, an 8:30 PM egress
 * check read by a chair abroad says 3:30 AM, and nothing on the page says the
 * clock is someone else's.
 */
export function houseTime(instant: string | Date, pattern: string): string {
  const at = typeof instant === "string" ? parseISO(instant) : instant;
  return formatInTimeZone(at, HOUSE_TIME_ZONE, pattern);
}

/** The calendar date an instant fell on at the house, "yyyy-MM-dd". */
export function houseDateOf(instant: Date): string {
  return formatInTimeZone(instant, HOUSE_TIME_ZONE, "yyyy-MM-dd");
}

/**
 * Calendar days from when something happened to an event date, counted in
 * house days. `differenceInCalendarDays` counts in whatever zone the machine
 * runs in — UTC on Vercel — so an invite submitted at 9:00 PM house time landed a
 * day late on the curve, and "days out" rolled over at 8:00 PM.
 */
export function houseDaysBefore(eventDate: string, instant: Date): number {
  return differenceInCalendarDays(parseISO(eventDate), parseISO(houseDateOf(instant)));
}

/** Days until an event, from the house's working day (which runs to 06:00). */
export function houseDaysUntil(eventDate: string, now: Date = new Date()): number {
  return differenceInCalendarDays(parseISO(eventDate), parseISO(houseDay(now)));
}

/**
 * A zone-less wall-clock reading taken at the house — a Google Form export's
 * "YYYY-MM-DD hh:mm:ss" — as the instant it actually was.
 *
 * Built with `new Date(y, m, d, …)` it was read in the *importing machine's*
 * zone: the same file stored 17:25 UTC imported correctly, 13:25 UTC through
 * the app on Vercel, and 10:25 UTC from a machine eight hours ahead. The form ran in
 * the house time zone, so it is read as house time, wherever the import runs.
 */
export function fromHouseWallClock(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  const pad = (n: number) => String(n).padStart(2, "0");
  return fromZonedTime(
    `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`,
    HOUSE_TIME_ZONE,
  );
}

/**
 * The house's working date, as "yyyy-MM-dd". The night runs to 06:00 by the
 * rule above, so at 12:45 AM this is still the event's date.
 */
export function houseDay(now: Date = new Date()): string {
  // Six hours back on the house's own clock, not six absolute hours: the two
  // nights the clocks change, the boundary is still 6:00 AM at the house.
  const wall = toZonedTime(now, HOUSE_TIME_ZONE);
  wall.setHours(wall.getHours() - NEXT_DAY_BEFORE_HOUR);
  return format(wall, "yyyy-MM-dd");
}

/**
 * Resolve a template offset to a real instant.
 *
 * Plain subtraction from the event date is all that is needed, and it is also
 * what implements the Manual's Saturday rule for free: a Saturday event shifts
 * every prep weekday forward by one on its own. Weekday names are therefore
 * always derived from the result, never stored.
 */
export function resolveDueAt(
  eventDate: string,
  dayOffset: number,
  timeOfDay: string | null,
): Date | null {
  if (!timeOfDay) return null;

  const hours = Number(timeOfDay.slice(0, 2));
  let day = addDays(parseISO(eventDate), dayOffset);
  if (hours < NEXT_DAY_BEFORE_HOUR) day = addDays(day, 1);

  const local = `${format(day, "yyyy-MM-dd")}T${timeOfDay}:00`;
  return fromZonedTime(local, HOUSE_TIME_ZONE);
}

/** The calendar date a T-offset falls on, ignoring time of day. */
export function resolveDate(eventDate: string, dayOffset: number) {
  return addDays(parseISO(eventDate), dayOffset);
}

/** "T−14", "T−0", "T+1". Uses the Manual's minus sign, not a hyphen. */
export function offsetLabel(dayOffset: number) {
  if (dayOffset > 0) return `T+${dayOffset}`;
  return dayOffset === 0 ? "T−0" : `T−${Math.abs(dayOffset)}`;
}

/**
 * The URL segment for a T-date: "14" is T−14, "0" is T−0, "p1" is T+1. The
 * runway counts down, so a bare number stays the common case; the days after
 * an event get a prefix rather than a sign, which a path would mangle.
 */
export function offsetSlug(dayOffset: number) {
  return dayOffset > 0 ? `p${dayOffset}` : String(Math.abs(dayOffset));
}

/** The inverse of `offsetSlug`, or null for anything else. */
export function parseOffsetSlug(slug: string) {
  const after = slug.match(/^p(\d+)$/);
  if (after) return Number(after[1]);
  return /^\d+$/.test(slug) ? -Number(slug) || 0 : null;
}

/** "T−14 · Friday 3 October" — the weekday derived, never assumed. */
export function offsetHeading(eventDate: string, dayOffset: number) {
  return `${offsetLabel(dayOffset)} · ${format(
    resolveDate(eventDate, dayOffset),
    "EEEE d MMMM",
  )}`;
}

/** Local display time for a run-sheet entry, e.g. "10:30 AM". */
export function formatTimeOfDay(timeOfDay: string | null) {
  if (!timeOfDay) return null;
  const [hours, minutes] = timeOfDay.split(":").map(Number);
  const suffix = hours < 12 ? "AM" : "PM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

/**
 * Doors and shifts by event type. Parties run 10:00 PM–1:00 AM in two shifts;
 * darties run 3:00–6:00 PM in two. The darty shift times come from the Darties
 * Job List doc, which the Manual's own darty section contradicts — the doc wins.
 */
export const EVENT_CLOCK = {
  PARTY: {
    doorsOpen: "22:00",
    doorsClose: "01:00",
    shifts: [
      { label: "Shift 1", startsAt: "22:00", endsAt: "23:30" },
      { label: "Shift 2", startsAt: "23:30", endsAt: "01:00" },
    ],
  },
  DARTY: {
    doorsOpen: "15:00",
    doorsClose: "18:00",
    shifts: [
      { label: "Shift 1", startsAt: "15:00", endsAt: "16:30" },
      { label: "Shift 2", startsAt: "16:30", endsAt: "18:00" },
    ],
  },
} as const;

/** The bulk spirit order takes about two weeks. */
export const BULK_SPIRIT_LEAD_DAYS = 14;

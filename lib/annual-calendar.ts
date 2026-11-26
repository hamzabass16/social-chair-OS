import { ANNUAL_CALENDAR, type CalendarSlot } from "@/lib/seed-data/annual-calendar";

/*
 * The Annual Party Calendar, read from the Manual's own table, so a theme that
 * rotates reaches the app the day the chair edits the Manual. Pure; the seed in
 * `lib/seed-data/annual-calendar.ts` is only the fallback for a Manual that
 * does not parse, and the page says when it is in use.
 *
 * Nothing here is keyed by an event's name. What a slot is — a darty, a
 * recurring night, a range of several — comes from the table's own words.
 */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export type ParsedSlot = CalendarSlot & {
  /** "2-3 Summer Darties": the plan starts with the lower count… */
  count: number;
  /** …and offers one more at a time up to the higher. */
  max: number;
  /** "Throughout": a standing night, never a dated slot. */
  recurring: boolean;
};

const clean = (text: string) =>
  text
    .replace(/\\/g, "")
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ")
    .trim();

function cells(line: string) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}

/** Months named in the When column. Seasons stand for their months; "Throughout" is all of them. */
export function monthsOf(when: string): number[] {
  const text = when.toLowerCase();
  if (/throughout|year[- ]round/.test(text)) return MONTHS.map((_, index) => index + 1);
  const named = MONTHS.flatMap((month, index) => (text.includes(month) ? [index + 1] : []));
  if (named.length > 0) return named;
  const seasons: [RegExp, number[]][] = [
    [/spring/, [4, 5, 6]],
    [/summer/, [6, 7, 8]],
    [/fall|autumn/, [9, 10, 11]],
    [/winter/, [12, 1, 2]],
  ];
  return [...new Set(seasons.flatMap(([pattern, months]) => (pattern.test(text) ? months : [])))].sort((a, b) => a - b);
}

export function toSlot(when: string, event: string, theme: string, purpose: string): ParsedSlot | null {
  // The event's name is its first bold run; anything after it is commentary.
  const bold = event.match(/\*\*(.+?)\*\*/);
  const raw = clean(bold ? bold[1] : event);
  const range = raw.match(/^(\d+)\s*[-–]\s*(\d+)\s+(.*)$/);
  const single = range ? null : raw.match(/^(\d+)\s+(.*)$/);
  const name = clean(range ? range[3] : single ? single[2] : raw);
  const count = range ? Number(range[1]) : single ? Number(single[1]) : 1;
  if (!name) return null;
  const months = monthsOf(clean(when));
  if (months.length === 0) return null;
  return {
    name,
    theme: clean(theme),
    months,
    when: clean(when),
    purpose: clean(purpose),
    type: /\bdart(y|ies)\b/i.test(name) ? "DARTY" : "PARTY",
    count,
    max: range ? Math.max(count, Number(range[2])) : count,
    recurring: months.length === 12,
  };
}

export type CalendarParse = { ok: true; slots: ParsedSlot[] } | { ok: false; reason: string };

/**
 * The table under "Annual Party Calendar", columns matched by header text —
 * When, Event, Theme, Purpose — never by position.
 */
export function parseAnnualCalendar(markdown: string): CalendarParse {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => /annual party calendar/i.test(line) && /^#/.test(line));
  if (start === -1) return { ok: false, reason: "The Manual has no Annual Party Calendar heading." };
  const headerAt = lines.findIndex((line, index) => index > start && line.trim().startsWith("|"));
  if (headerAt === -1) return { ok: false, reason: "The Annual Party Calendar has no table." };
  const header = cells(lines[headerAt]).map((cell) => clean(cell).toLowerCase());
  const col = {
    when: header.findIndex((cell) => cell.startsWith("when")),
    event: header.findIndex((cell) => cell.startsWith("event")),
    theme: header.findIndex((cell) => cell.includes("theme")),
    purpose: header.findIndex((cell) => cell.includes("purpose") || cell.includes("scale")),
  };
  if (col.when < 0 || col.event < 0 || col.theme < 0) {
    return { ok: false, reason: "The Annual Party Calendar's table lost its When, Event or Theme column." };
  }
  const slots: ParsedSlot[] = [];
  for (const line of lines.slice(headerAt + 2)) {
    if (!line.trim().startsWith("|")) break;
    const row = cells(line);
    const slot = toSlot(row[col.when] ?? "", row[col.event] ?? "", row[col.theme] ?? "", col.purpose >= 0 ? (row[col.purpose] ?? "") : "");
    if (slot) slots.push(slot);
  }
  if (slots.length === 0) return { ok: false, reason: "The Annual Party Calendar's table has no rows the app can read." };
  return { ok: true, slots };
}

/** The seed, shaped like a parse, for a Manual that does not parse. */
export function fallbackCalendar(): ParsedSlot[] {
  return ANNUAL_CALENDAR.map((slot) => ({
    ...slot,
    count: /dart(y|ies)$/i.test(slot.name) && slot.months.length > 1 ? 2 : 1,
    max: /dart(y|ies)$/i.test(slot.name) && slot.months.length > 1 ? 3 : 1,
    recurring: slot.months.length >= 8,
  }));
}

/** Dated slots whose month matches, never a recurring night. */
export function slotsForDate(slots: ParsedSlot[], date: string) {
  const month = Number(date.slice(5, 7));
  return slots.filter((slot) => !slot.recurring && slot.months.includes(month));
}

/** The calendar to use: the Manual's table when it parses, the seed when it does not. */
export function calendarFrom(markdown: string | null | undefined) {
  const parsed = markdown ? parseAnnualCalendar(markdown) : null;
  return parsed?.ok ? { slots: parsed.slots, fromManual: true } : { slots: fallbackCalendar(), fromManual: false };
}

/** One of a slot that comes several to a year: "Summer Darties" → "Summer Darty". */
export function singular(name: string) {
  return name.replace(/ies$/i, "y").replace(/([^s])s$/i, "$1");
}

/** A slot the plan can hold several of, and how to name the next one. */
export function repeatables(slots: ParsedSlot[]) {
  return slots
    .filter((slot) => !slot.recurring && slot.max > 1)
    .map((slot) => ({ name: singular(slot.name), theme: slot.theme, type: slot.type, max: slot.max }));
}

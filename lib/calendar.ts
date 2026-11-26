import type { ParsedSlot } from "@/lib/annual-calendar";

/*
 * What the calendar, the Next party card and the alerts all expect to happen.
 * **One resolver, so the three can never disagree.** Pure — dates are
 * "yyyy-MM-dd" strings in and out, and every sum is done on UTC calendar dates —
 * so `npm run check:calendar` runs it under every zone.
 *
 * Four kinds:
 * - **past**: any event before today, any term.
 * - **scheduled**: an event from today on.
 * - **planned**: a dated slot in this term's Summertime plan with no event.
 * - **ghost** (needs scheduling): last term's event, moved forward 364 days —
 *   which keeps the weekday — with nothing covering it.
 *
 * An event of the **same type within 14 days** covers a plan slot or a ghost;
 * a darty never covers a party. A plan slot suppresses the ghost it replaces,
 * by the same rule. Ghosts are for future dates only. The Annual Party
 * Calendar is the last resort, for a term with neither a plan nor history, and
 * gives undated slots only.
 */

export type EventType = "PARTY" | "DARTY";
export type Floors = "ONE" | "TWO";
export type Kind = "past" | "scheduled" | "planned" | "ghost";

export type CalEvent = {
  id: string;
  name: string;
  theme: string | null;
  date: string;
  type: EventType;
  floors: Floors;
  status: string;
  termId: string;
};

export type PlanSlotInput = {
  slot: string;
  theme: string | null;
  date: string | null;
  type: EventType;
  floors: Floors;
  eventId: string | null;
};

export type Expected = {
  key: string;
  kind: Kind;
  name: string;
  theme: string | null;
  date: string;
  type: EventType;
  floors: Floors;
  /** Set for past and scheduled. */
  eventId: string | null;
  status: string | null;
  /** A ghost: the event it repeats. */
  lastYear: { id: string; name: string; date: string } | null;
};

export type Undated = { name: string; theme: string; when: string; months: number[]; type: EventType };

export const COVER_DAYS = 14;
export const GHOST_SHIFT_DAYS = 364;
/** A ghost starts alerting four weeks out, and escalates inside T−14. */
export const ALERT_LEAD_DAYS = 28;
export const RUNWAY_END = 1;

export function runwayStart(type: EventType) {
  return type === "DARTY" ? -7 : -14;
}

/* ── Calendar dates, zone-free ───────────────────────────────────────────── */

const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

export function addDays(iso: string, days: number) {
  return new Date(utc(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`: positive when `b` is later. */
export function daysBetween(a: string, b: string) {
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** 0 is Monday. */
export function weekday(iso: string) {
  return (new Date(utc(iso)).getUTCDay() + 6) % 7;
}

/* ── The resolver ────────────────────────────────────────────────────────── */

const covers = (event: { type: EventType; date: string }, item: { type: EventType; date: string }) =>
  event.type === item.type && Math.abs(daysBetween(event.date, item.date)) <= COVER_DAYS;

export function resolveExpected(input: {
  events: CalEvent[];
  previousTermId: string | null;
  plan: PlanSlotInput[];
  today: string;
  /** The Annual Party Calendar, shown undated when there is neither a plan nor history. */
  slots?: ParsedSlot[];
}): { items: Expected[]; undated: Undated[] } {
  const { events, previousTermId, plan, today } = input;
  const items: Expected[] = events.map((event) => ({
    key: `event:${event.id}`,
    kind: event.date < today ? "past" : "scheduled",
    name: event.name,
    theme: event.theme,
    date: event.date,
    type: event.type,
    floors: event.floors,
    eventId: event.id,
    status: event.status,
    lastYear: null,
  }));

  const dated = plan.filter((slot): slot is PlanSlotInput & { date: string } => slot.date !== null);
  for (const slot of dated) {
    if (slot.eventId || slot.date < today || events.some((event) => covers(event, slot))) continue;
    items.push({
      key: `plan:${slot.slot}:${slot.date}`,
      kind: "planned",
      name: slot.slot,
      theme: slot.theme,
      date: slot.date,
      type: slot.type,
      floors: slot.floors,
      eventId: null,
      status: null,
      lastYear: null,
    });
  }

  const history = events.filter((event) => event.termId === previousTermId);
  for (const source of history) {
    const ghost = { type: source.type, date: addDays(source.date, GHOST_SHIFT_DAYS) };
    if (ghost.date < today) continue;
    if (events.some((event) => covers(event, ghost))) continue;
    if (dated.some((slot) => covers(slot, ghost))) continue;
    items.push({
      key: `ghost:${source.id}`,
      kind: "ghost",
      name: source.name,
      theme: source.theme,
      date: ghost.date,
      type: source.type,
      floors: source.floors,
      eventId: null,
      status: null,
      lastYear: { id: source.id, name: source.name, date: source.date },
    });
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  // Neither a plan nor history: the Annual Party Calendar, undated.
  const undated =
    dated.length === 0 && history.length === 0
      ? (input.slots ?? []).filter((slot) => !slot.recurring).map((slot) => ({
          name: slot.name,
          theme: slot.theme,
          when: slot.when,
          months: slot.months,
          type: slot.type,
        }))
      : [];
  return { items, undated };
}

/** The next thing on the calendar from today: an event, a planned slot or a ghost. */
export function nextExpected(items: Expected[], today: string) {
  return items.find((item) => item.kind !== "past" && item.date >= today) ?? null;
}

/* ── Alerts and notes ────────────────────────────────────────────────────── */

/**
 * A ghost's alert: from four weeks before its date, escalating once inside
 * its T−14. Never before — so the year's ghosts do not all alert at once.
 */
export function ghostAlert(item: Expected, today: string) {
  if (item.kind !== "ghost") return null;
  const daysOut = daysBetween(today, item.date);
  if (daysOut > ALERT_LEAD_DAYS || daysOut < 0) return null;
  return {
    urgent: daysOut <= -runwayStart(item.type),
    planningStarts: addDays(item.date, runwayStart(item.type)),
    alertFrom: addDays(item.date, -ALERT_LEAD_DAYS),
  };
}

/**
 * A party whose T−14 falls between 20 December and 2 January: the Grain spirit
 * order has to go in before the holidays — delivery takes two weeks and slows
 * over the break. Darties have no bulk order.
 */
export function holidayOrderNote(item: { date: string; type: EventType }) {
  if (item.type !== "PARTY") return null;
  const start = addDays(item.date, runwayStart(item.type));
  const md = start.slice(5);
  return md >= "12-20" || md <= "01-02" ? start : null;
}

/* ── The month grid and its runway bands ─────────────────────────────────── */

/** Monday-first weeks covering the month "yyyy-MM". */
export function monthGrid(month: string): string[][] {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const end = addDays(last, 6 - weekday(last));
  const weeks: string[][] = [];
  for (let day = addDays(first, -weekday(first)); day <= end; day = addDays(day, 1)) {
    if (weeks.length === 0 || weeks.at(-1)!.length === 7) weeks.push([]);
    weeks.at(-1)!.push(day);
  }
  return weeks;
}

export function shiftMonth(month: string, by: number) {
  const year = Number(month.slice(0, 4));
  const index = year * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export type Band = { key: string; kind: Kind; start: string; end: string };

export function bandOf(item: Expected): Band {
  return { key: item.key, kind: item.kind, start: addDays(item.date, runwayStart(item.type)), end: addDays(item.date, RUNWAY_END) };
}

export type Placed = { key: string; kind: Kind; col: number; span: number; lane: number; opensHere: boolean; closesHere: boolean };

/**
 * The bands crossing one week, each in the first lane free for its span, so
 * overlapping runways stack instead of hiding each other.
 */
export function layoutWeek(week: string[], bands: Band[]): Placed[] {
  const first = week[0];
  const last = week[week.length - 1];
  const crossing = bands
    .filter((band) => band.start <= last && band.end >= first)
    .sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
  const lanes: number[][] = [];
  return crossing.map((band) => {
    const col = Math.max(0, daysBetween(first, band.start));
    const endCol = Math.min(week.length - 1, daysBetween(first, band.end));
    let lane = lanes.findIndex((taken) => taken.every((c) => c < col || c > endCol));
    if (lane === -1) lane = lanes.push([]) - 1;
    for (let c = col; c <= endCol; c++) lanes[lane].push(c);
    return {
      key: band.key,
      kind: band.kind,
      col,
      span: endCol - col + 1,
      lane,
      opensHere: band.start >= first,
      closesHere: band.end <= last,
    };
  });
}

export type DayState = "done" | "open" | "overdue";

/** A runway day's state from its tasks: all done, any open, or open and past. */
export function dayState(tasks: { done: boolean }[], date: string, today: string): DayState | null {
  if (tasks.length === 0) return null;
  if (tasks.every((task) => task.done)) return "done";
  return date < today ? "overdue" : "open";
}

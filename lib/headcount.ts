/*
 * How many brothers a post takes, as the Manual writes it: a number, a range,
 * or either with a condition. Read as a minimum, a maximum and a note, shown
 * the same way everywhere, and written back in the Manual's own words so the
 * next sync reads it the same. Pure; `npm run check:roster` covers every form
 * the Manual uses.
 *
 *   "1"                 1 to 1
 *   "1-2"               1 to 2
 *   "2 (4 at close)"    2 to 2, note "4 at close" (extra brothers from posts
 *                       winding down at close, as the coat check post says)
 *   "1, if needed"      0 to 1, note "if needed": the condition lets it go unfilled
 *   "1-2, can be incorporated into the relief runner if there are not enough
 *    brothers."         0 to 2, the same: the Manual lets it fold into another post
 */

export type Headcount = { min: number; max: number; note: string };

/** A condition under which the post may go unfilled: its minimum is 0. */
const OPTIONAL = /\bif needed\b|\bcan be incorporated\b/i;

/** The count in a Manual cell, or null when it does not start with one. */
export function parseHeadcount(text: string): Headcount | null {
  const cell = text.split("\\").join("").replace(/\*/g, "").trim();
  const match = cell.match(/^(\d+)(?:\s*[-–—]\s*(\d+))?/);
  if (!match) return null;
  const low = Number(match[1]);
  const high = match[2] !== undefined ? Number(match[2]) : low;
  const rest = cell.slice(match[0].length).trim();
  const note = (rest.match(/^\(([^)]*)\)/)?.[1] ?? rest.replace(/^[,;:]\s*/, "")).trim().replace(/[.]$/, "");
  return { min: OPTIONAL.test(note) ? 0 : Math.min(low, high), max: Math.max(low, high), note };
}

/** "1", "1–2", "2 · 4 at close", "0–1 · if needed": the range, and the Manual's condition. */
export function formatHeadcount(count: Headcount) {
  const range = count.min === count.max ? `${count.max}` : `${count.min}–${count.max}`;
  return count.note ? `${range} · ${count.note}` : range;
}

/** The range alone, for a tight cell. */
export const formatRange = (count: Pick<Headcount, "min" | "max">) => (count.min === count.max ? `${count.max}` : `${count.min}–${count.max}`);

/**
 * Back into the Manual's words, so the next sync reads the same count: a
 * condition that makes a post optional follows a comma, any other note goes in
 * brackets. An optional post keeps the 1 the Manual writes before it.
 */
export function manualHeadcount(count: Headcount) {
  const low = count.min === 0 && OPTIONAL.test(count.note) ? Math.min(1, count.max) : count.min;
  const range = low === count.max ? `${count.max}` : `${low}-${count.max}`;
  if (!count.note) return range;
  return OPTIONAL.test(count.note) ? `${range}, ${count.note}` : `${range} (${count.note})`;
}

/** Where a post stands against its range. Advisory, like every roster check. */
export function headcountStatus(assigned: number, count: Pick<Headcount, "min" | "max">): "under" | "within" | "over" {
  if (assigned < count.min) return "under";
  if (assigned > count.max) return "over";
  return "within";
}

/**
 * The roster is filled when every post has at least its minimum in every
 * shift: extras above it never count towards the share, and an optional post
 * needs no one.
 */
export function rosterFill(posts: { min: number; assigned: number[] }[]) {
  const required = posts.reduce((total, post) => total + post.min * post.assigned.length, 0);
  const filled = posts.reduce((total, post) => total + post.assigned.reduce((sum, n) => sum + Math.min(n, post.min), 0), 0);
  return { required, filled, complete: filled >= required };
}

/** The three fields a count is kept in. */
export const COUNT_FIELDS = ["brothersRequired", "brothersMax", "brothersNote"] as const;

/**
 * A change to a post's count, as one: "Brothers 1 → 0–1 · if needed", not three
 * field changes. Null when the count did not change.
 */
export function countChange(before: Record<string, unknown>, after: Record<string, unknown>) {
  const of = (fields: Record<string, unknown>): Headcount => ({
    min: Number(fields.brothersRequired),
    max: Number(fields.brothersMax ?? fields.brothersRequired),
    note: String(fields.brothersNote ?? ""),
  });
  const from = formatHeadcount(of(before));
  const to = formatHeadcount(of(after));
  return from === to ? null : `Brothers ${from} → ${to}`;
}

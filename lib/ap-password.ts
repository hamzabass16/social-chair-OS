import "server-only";

import { and, eq, isNotNull, ne } from "drizzle-orm";

import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";
import { loadApprovedGreens } from "@/lib/greens";

/**
 * The after-party password.
 *
 * The Manual draws it from The Greens at the 6:00 PM guest list lock and changes
 * it every event. Doing that by hand means opening a doc, picking a name, and
 * remembering which ones have already gone out this year — the last part being
 * the one nobody actually does.
 *
 * The pool is the Greens entries an ADMIN approved (`lib/greens.ts`). The doc
 * mixes usable names with entries that must never be a password, so a name
 * the sync reads waits as PENDING until someone says yes; nothing unreviewed
 * ever reaches the T−0 screen.
 */
export async function loadGreensPool(): Promise<string[]> {
  const names = (await loadApprovedGreens()).map((entry) => entry.name);
  /*
   * An empty pool is a problem to state, not a fact to act on: reporting "all
   * 0 names used" would offer to reset the term's password history, which
   * wipes every event's AP password and cannot help.
   */
  if (names.length === 0) {
    throw new Error("No Greens are approved, so no AP password can be drawn. Approve names in Settings → The Greens.");
  }
  return names;
}

export type PasswordPool = {
  pool: string[];
  /** Already used by an event in this term, including the current one. */
  used: string[];
  available: string[];
  /** Every name has been used this term. */
  exhausted: boolean;
};

/**
 * What is left to draw from, for one term.
 *
 * The academic year is the reuse window: a password from two years ago is fine,
 * one from October is not. The current event's own password is excluded from
 * `used` so that re-rolling does not treat the value being replaced as spent.
 */
export async function loadPasswordPool(
  termId: string,
  currentEventId: string,
): Promise<PasswordPool> {
  const pool = await loadGreensPool();

  const priorEvents = await db.query.events.findMany({
    where: and(
      eq(events.termId, termId),
      ne(events.id, currentEventId),
      isNotNull(events.apPassword),
    ),
    columns: { apPassword: true },
  });

  const used = priorEvents
    .map((event) => event.apPassword)
    .filter((password): password is string => Boolean(password));

  const spent = new Set(used.map(normalise));
  const available = pool.filter((name) => !spent.has(normalise(name)));

  return { pool, used, available, exhausted: available.length === 0 };
}

/**
 * Uniform draw.
 *
 * `Math.random` is right here and a cryptographic source would be theatre: this
 * is a door password read aloud at a party, and the security property that
 * matters is that it changes every event, not that it is unguessable.
 */
export function drawPassword(available: string[]): string | null {
  if (available.length === 0) return null;
  return available[Math.floor(Math.random() * available.length)];
}

/** Case and spacing vary between hand-typed entries; identity should not. */
function normalise(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * The oldest password used this term, for the exhausted case.
 *
 * Offered as a deliberate reuse rather than a silent repeat — if every name has
 * gone out, the honest options are to reuse the one furthest from memory or to
 * clear the term's history, and both are the chair's call.
 */
export async function oldestUsedPassword(termId: string, currentEventId: string) {
  const priorEvents = await db.query.events.findMany({
    where: and(
      eq(events.termId, termId),
      ne(events.id, currentEventId),
      isNotNull(events.apPassword),
    ),
    columns: { apPassword: true, date: true },
    orderBy: (event, { asc }) => [asc(event.date)],
  });
  return priorEvents[0]?.apPassword ?? null;
}

import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { and, asc, eq, inArray, notInArray, or, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { greensEntries } from "@/lib/db/schema";
import { normaliseGreen, parseGreens, validateGreensSync } from "@/lib/greens-parse";

/*
 * The AP password pool, synced from The Greens in Drive and gated by an ADMIN.
 *
 * The source mixes usable nicknames with entries that must never be read
 * aloud at a door. So the export itself is never stored or shown: each name
 * in it becomes a `greens_entry`, and a new one is PENDING until an ADMIN
 * approves or denies it. DENIED is the denylist, kept as data, so a name the
 * chair refused once is never asked about again. Only APPROVED names still in
 * the doc are drawn.
 *
 * The first time, the filtered repository mirror is the approved set: that
 * filter was a person's judgement, already made.
 */

function mirrorNames(): string[] {
  const raw = readFileSync(join(process.cwd(), "context", "the-greens.md"), "utf8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter(Boolean);
}

/** Seeds the approved set from the mirror, once, on an empty table. */
export async function ensureGreensSeeded() {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(greensEntries);
  if (count > 0) return;
  const unique = new Map(mirrorNames().map((name) => [normaliseGreen(name), name]));
  if (unique.size === 0) return;
  await db
    .insert(greensEntries)
    .values([...unique].map(([normalized, name]) => ({ name, normalized, status: "APPROVED" as const, inSource: true, decidedAt: new Date() })))
    .onConflictDoNothing();
}

/** Brings the entries in line with the doc. Throws a sentence when the export is not a list. */
export async function followGreens(content: string, title?: string) {
  await ensureGreensSeeded();
  const names = parseGreens(content, title);
  // The document's own title, read as a name before the reader knew better.
  if (title) await db.delete(greensEntries).where(and(eq(greensEntries.normalized, normaliseGreen(title)), eq(greensEntries.status, "PENDING")));
  const [{ inSource }] = await db
    .select({ inSource: sql<number>`count(*) filter (where ${greensEntries.inSource})::int` })
    .from(greensEntries);
  const valid = validateGreensSync(names, inSource);
  if (!valid.ok) throw new Error(valid.reason);

  const keys = names.map(normaliseGreen);
  // New names wait for an ADMIN; a known one is simply still in the doc.
  await db
    .insert(greensEntries)
    .values(names.map((name) => ({ name, normalized: normaliseGreen(name), status: "PENDING" as const, inSource: true })))
    .onConflictDoUpdate({ target: greensEntries.normalized, set: { inSource: true } });
  // Added in the app and pasted into the doc, then removed from it: removal from the doc is the decision.
  await db
    .update(greensEntries)
    .set({ inSource: false, addedInApp: sql`${greensEntries.addedInApp} and not ${greensEntries.inSource}` })
    .where(notInArray(greensEntries.normalized, keys));
  const pending = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(greensEntries)
    .where(and(eq(greensEntries.status, "PENDING"), eq(greensEntries.inSource, true)));
  return { read: names.length, pending: pending[0].count };
}

/** The names that may be drawn: approved, and in the doc or added in the app. */
export async function loadApprovedGreens(): Promise<{ name: string; addedInApp: boolean }[]> {
  await ensureGreensSeeded();
  return db.query.greensEntries.findMany({
    where: and(eq(greensEntries.status, "APPROVED"), or(eq(greensEntries.inSource, true), eq(greensEntries.addedInApp, true))),
    orderBy: [asc(greensEntries.firstSeenAt), asc(greensEntries.name)],
    columns: { name: true, addedInApp: true },
  });
}

export async function loadGreensReview() {
  await ensureGreensSeeded();
  return db.query.greensEntries.findMany({
    where: or(eq(greensEntries.inSource, true), eq(greensEntries.addedInApp, true)),
    orderBy: [asc(greensEntries.status), asc(greensEntries.name)],
  });
}

export async function countPendingGreens() {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(greensEntries)
    .where(and(eq(greensEntries.status, "PENDING"), eq(greensEntries.inSource, true)));
  return count;
}

export async function decideGreens(ids: string[], status: "APPROVED" | "DENIED" | "PENDING", userId: string | null) {
  if (ids.length === 0) return;
  await db
    .update(greensEntries)
    .set({ status, decidedAt: status === "PENDING" ? null : new Date(), decidedByUserId: status === "PENDING" ? null : userId })
    .where(inArray(greensEntries.id, ids));
}

/**
 * A name added by an ADMIN: approved and drawn at once. Until The Greens in
 * Drive carries it too, Sync review hands over the line to paste.
 */
export async function addGreen(name: string, userId: string | null) {
  const clean = name.trim().replace(/\s+/g, " ");
  const normalized = normaliseGreen(clean);
  const existing = await db.query.greensEntries.findFirst({ where: eq(greensEntries.normalized, normalized) });
  if (existing?.status === "DENIED") return { ok: false as const, error: `${existing.name} was denied; review it again from the Denied list.` };
  if (existing) return { ok: false as const, error: `${existing.name} is already in The Greens.` };
  await db.insert(greensEntries).values({ name: clean, normalized, status: "APPROVED", inSource: false, addedInApp: true, decidedAt: new Date(), decidedByUserId: userId });
  return { ok: true as const };
}

/** Names added in the app that the doc does not carry yet: the Greens' side of Sync review. */
export async function greensToPaste() {
  return db.query.greensEntries.findMany({
    where: and(eq(greensEntries.addedInApp, true), eq(greensEntries.inSource, false), eq(greensEntries.status, "APPROVED")),
    columns: { id: true, name: true },
    orderBy: [asc(greensEntries.name)],
  });
}

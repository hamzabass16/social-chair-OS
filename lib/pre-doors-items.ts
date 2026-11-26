import "server-only";

import { asc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { eventPreDoorsItems } from "@/lib/db/schema";
import { loadPreDoorsStandard } from "@/lib/owned-standards";
import type { PreDoorsItem } from "@/lib/seed-data/pre-doors-items";

/** The one item the app derives rather than anyone ticking it. */
export const ROSTER_ITEM = { key: "roster-filled", title: "Roster 100% filled", detail: "Derived from the roster builder, not ticked." } as const;

/**
 * An event's pre-doors checklist: its own copy once edited, the standard until
 * then. The computed roster item is reported separately, with whether this
 * event has hidden it.
 */
export async function preDoorsItemsFor(eventId: string): Promise<{ own: boolean; items: PreDoorsItem[]; rosterHidden: boolean }> {
  const rows = await db.query.eventPreDoorsItems.findMany({
    where: eq(eventPreDoorsItems.eventId, eventId),
    orderBy: [asc(eventPreDoorsItems.sortOrder)],
  });
  if (rows.length === 0) return { own: false, items: await loadPreDoorsStandard(), rosterHidden: false };
  return {
    own: true,
    items: rows
      .filter((row) => !row.computed)
      .map((row) => ({ key: row.key, title: row.title, detail: row.detail, time: row.time ?? undefined, owner: row.owner ?? undefined })),
    rosterHidden: rows.some((row) => row.computed && row.key === ROSTER_ITEM.key && row.hidden),
  };
}

/**
 * Before the standard changes, every event still reading it takes a copy of the
 * version it has: an edit to the standard never rewrites an event's checklist,
 * or the done count of one already run.
 */
export async function freezePreDoors() {
  const [all, owning] = await Promise.all([
    db.query.events.findMany({ columns: { id: true } }),
    db.selectDistinct({ eventId: eventPreDoorsItems.eventId }).from(eventPreDoorsItems),
  ]);
  const has = new Set(owning.map((row) => row.eventId));
  for (const event of all) if (!has.has(event.id)) await ensureOwnPreDoors(event.id);
}

/** Copies the standard onto the event, once, so an edit touches this event only. */
export async function ensureOwnPreDoors(eventId: string) {
  const existing = await db.query.eventPreDoorsItems.findFirst({ where: eq(eventPreDoorsItems.eventId, eventId), columns: { id: true } });
  if (existing) return;
  const standard = await loadPreDoorsStandard();
  await db
    .insert(eventPreDoorsItems)
    .values([
      ...standard.map((item, index) => ({
        eventId,
        key: item.key,
        title: item.title,
        detail: item.detail,
        time: item.time ?? null,
        owner: item.owner ?? null,
        sortOrder: index,
      })),
      { eventId, key: ROSTER_ITEM.key, title: ROSTER_ITEM.title, detail: ROSTER_ITEM.detail, computed: true, sortOrder: standard.length },
    ])
    .onConflictDoNothing();
}

import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";

/**
 * An event's own copies — its tasks, posts, checklist, the posts logged
 * against it — are part of its term's record. A past term is history:
 * readable, never written.
 */
export async function writableEvent(eventId: string) {
  const event = await db.query.events.findFirst({ where: eq(events.id, eventId), with: { term: true } });
  if (!event) return { ok: false as const, error: "Event not found." };
  if (!event.term.isActive) return { ok: false as const, error: "Past terms are read-only. Switch to the active term." };
  return { ok: true as const, event };
}

import "server-only";

import { asc, eq } from "drizzle-orm";

import { readViewedEventId } from "@/app/actions/event";
import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";
import { loadTermContext } from "@/lib/terms";
import { houseDay } from "@/lib/timeline";

/**
 * Everything below the Dashboard is scoped to one event, the way everything is
 * scoped to one term. The selection persists in a cookie, and is validated
 * against the viewed term — switching term must not leave a stale event from
 * another year selected.
 *
 * `preferredId` comes from a link that is about one event — a timeline task's
 * `?event=` — and wins over the cookie for that page, without changing it.
 */
export async function loadEventContext(preferredId?: string) {
  const term = await loadTermContext();

  const termEvents = term.viewed
    ? await db.query.events.findMany({
        where: eq(events.termId, term.viewed.id),
        orderBy: [asc(events.date)],
        with: { metrics: true },
      })
    : [];

  const requestedId = await readViewedEventId();
  const viewedEvent =
    termEvents.find((event) => event.id === preferredId) ??
    termEvents.find((event) => event.id === requestedId) ??
    defaultEvent(termEvents);

  return {
    term,
    events: termEvents,
    viewedEvent: viewedEvent ?? null,
    /** Past terms are viewable but never writable. */
    readOnly: term.readOnly,
  };
}

/**
 * With no explicit choice, the soonest event that has not happened yet is the
 * one being worked on; failing that, the most recent.
 */
function defaultEvent<T extends { date: string }>(list: T[]) {
  if (list.length === 0) return undefined;
  // The house day, not the UTC date: from 8:00 PM house time UTC is already
  // tomorrow, so on event night the default flipped away from tonight's event
  // exactly as the pre-doors checks began.
  const today = houseDay();
  return list.find((event) => event.date >= today) ?? list[list.length - 1];
}

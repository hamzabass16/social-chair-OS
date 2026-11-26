import "server-only";

import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { cache } from "react";

import { arrivalCurve, invitesOpenOn, seriesOf, type ArrivalCurve, type ArrivalRow } from "@/lib/arrival";
import { CHANNELS, daysBeforeOf, type Channel } from "@/lib/posts";
import { db } from "@/lib/db";
import { eventPosts, events, guests, tasks } from "@/lib/db/schema";
import { houseDay, houseDaysUntil, houseTime } from "@/lib/timeline";

/*
 * The arrival curves, loaded. History and live come through the same
 * `arrivalCurve`, from the same columns.
 */

const COLUMNS = { eventId: true, guys: true, girls: true, submittedAt: true, status: true, decidedAt: true, paymentConfirmedAt: true } as const;

export type PastArrival = {
  id: string;
  name: string;
  date: string;
  type: "PARTY" | "DARTY";
  floors: "ONE" | "TWO";
  curve: ArrivalCurve;
  /** The rows the curve came from, for the insights. */
  rows: ArrivalRow[];
  /** The approval figures carry no flag, so the approved series and conversion may use them. */
  approvalReliable: boolean;
};

/**
 * Every past event with timestamped guest data, oldest first. An approval
 * flag never drops an event here: submission times and headcounts are not
 * approval figures. Only consumers of the approved series check
 * `approvalReliable`.
 */
export const loadPastArrivals = cache(async (before: string = houseDay()): Promise<PastArrival[]> => {
  const past = await db.query.events.findMany({
    where: lt(events.date, before),
    orderBy: [asc(events.date)],
    with: { metrics: true },
  });
  if (past.length === 0) return [];
  const rows = await db.query.guests.findMany({
    where: inArray(
      guests.eventId,
      past.map((event) => event.id),
    ),
    columns: COLUMNS,
  });
  const byEvent = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byEvent.get(row.eventId) ?? [];
    list.push(row);
    byEvent.set(row.eventId, list);
  }
  return past
    .map((event) => ({
      id: event.id,
      name: event.name,
      date: event.date,
      type: event.type,
      floors: event.floors,
      curve: arrivalCurve(byEvent.get(event.id) ?? [], event.date),
      rows: byEvent.get(event.id) ?? [],
      approvalReliable: !(event.metrics?.dataQualityAffects ?? []).includes("approvedGuests"),
    }))
    // Fewer timestamps than this and the curve is noise, not a shape to compare against.
    .filter((event) => event.curve.timed >= MIN_TIMED && event.curve.finalInvites > 0);
});

/** A past event's curve counts once this many of its guests have a submission time. */
export const MIN_TIMED = 20;

export type LiveArrival = {
  curve: ArrivalCurve;
  /** T−n today, or null outside the window. */
  daysOut: number | null;
  invitesOpen: string;
  /** Invites are open: the day has come, or someone has already submitted. */
  open: boolean;
};

/** The live event's curve, stopped at today. */
export async function loadLiveArrival(event: { id: string; date: string; type: "PARTY" | "DARTY" }): Promise<LiveArrival> {
  const [rows, formLive] = await Promise.all([
    db.query.guests.findMany({ where: eq(guests.eventId, event.id), columns: COLUMNS }),
    // The first task that publishes something is when the list opens.
    db.query.tasks.findFirst({
      where: and(eq(tasks.eventId, event.id), eq(tasks.isPost, true)),
      orderBy: [asc(tasks.dayOffset)],
      columns: { dayOffset: true },
    }),
  ]);
  const daysOut = houseDaysUntil(event.date);
  const invitesOpen = invitesOpenOn(event, formLive?.dayOffset ?? null);
  const curve = arrivalCurve(rows, event.date, Math.max(0, Math.min(daysOut, 14)));
  return {
    curve,
    daysOut: daysOut >= 0 ? daysOut : null,
    invitesOpen,
    open: houseDay() >= invitesOpen || curve.finalInvites > 0,
  };
}

/** Every past event's curves, shaped for the Analytics history. */
export async function loadArrivalHistoryView() {
  const [past, posts] = await Promise.all([loadPastArrivals(), loadPosts()]);
  return past.map((event) => ({
    id: event.id,
    name: event.name,
    date: event.date,
    approvalReliable: event.approvalReliable,
    approvalBasis: event.curve.approvalBasis,
    paidKnown: event.curve.paidKnown,
    invites: seriesOf(event.curve, "invites"),
    approved: seriesOf(event.curve, "approved"),
    paid: seriesOf(event.curve, "paid"),
    markers: markersFor(event, posts),
  }));
}

/** Every logged post, oldest first, or one event's. */
export const loadPosts = cache(async (eventId?: string) =>
  db.query.eventPosts.findMany({
    where: eventId ? eq(eventPosts.eventId, eventId) : undefined,
    orderBy: [asc(eventPosts.postedAt)],
  }),
);

/** An event's posts as chart markers: "Reel, Wed 8:40 PM". */
export function markersFor(event: { id: string; date: string }, posts: { eventId: string; channel: Channel; postedAt: Date }[]) {
  return posts
    .filter((post) => post.eventId === event.id)
    .map((post) => ({
      daysBefore: daysBeforeOf(event.date, post.postedAt),
      label: `${CHANNELS[post.channel].label}, ${houseTime(post.postedAt, "EEE h:mm a")}`,
    }));
}

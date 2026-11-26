import "server-only";

import { asc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { headcountStatus, rosterFill } from "@/lib/headcount";
import {
  assignments,
  brothers,
  eventJobPosts,
  shifts,
} from "@/lib/db/schema";

/**
 * The whole roster for one event: every post, every shift, and who is on each.
 *
 * Post structure is read-only here. It comes from the Manual via
 * `jobPostTemplates`, snapshotted onto the event at creation — the builder only
 * ever assigns brothers.
 */
export async function loadRoster(eventId: string) {
  const [posts, eventShifts, rows, roster] = await Promise.all([
    db.query.eventJobPosts.findMany({
      where: eq(eventJobPosts.eventId, eventId),
      orderBy: [asc(eventJobPosts.sortOrder)],
    }),
    db.query.shifts.findMany({
      where: eq(shifts.eventId, eventId),
      orderBy: [asc(shifts.sortOrder)],
    }),
    db.query.assignments.findMany({
      where: eq(assignments.eventId, eventId),
      with: { brother: true },
    }),
    db.query.brothers.findMany({
      where: eq(brothers.active, true),
      orderBy: [asc(brothers.name)],
    }),
  ]);

  const byCell = new Map<string, { id: string; brotherId: string; name: string }[]>();
  for (const row of rows) {
    const key = `${row.eventJobPostId}:${row.shiftId}`;
    const list = byCell.get(key) ?? [];
    list.push({ id: row.id, brotherId: row.brotherId, name: row.brother.name });
    byCell.set(key, list);
  }
  for (const list of byCell.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  return { posts, shifts: eventShifts, byCell, roster, assignments: rows };
}

export type RosterData = Awaited<ReturnType<typeof loadRoster>>;

/**
 * What is wrong with the roster right now.
 *
 * Every check is advisory. The chair sometimes knowingly double-books or runs a
 * post short while filling gaps, so nothing here blocks an assignment — it is
 * shown, and the chair decides.
 */
export function validateRoster(data: RosterData) {
  const understaffed: { post: string; shift: string; have: number; need: number }[] = [];
  const overstaffed: { post: string; shift: string; have: number; most: number }[] = [];
  const empty: { post: string; shift: string }[] = [];

  for (const post of data.posts) {
    for (const shift of data.shifts) {
      const assigned = data.byCell.get(`${post.id}:${shift.id}`) ?? [];
      const status = headcountStatus(assigned.length, { min: post.brothersRequired, max: post.brothersMax });
      if (status === "over") overstaffed.push({ post: post.name, shift: shift.label, have: assigned.length, most: post.brothersMax });
      // An optional post (at least 0) left empty is not a gap.
      if (assigned.length === 0 && post.brothersRequired > 0) {
        empty.push({ post: post.name, shift: shift.label });
      } else if (status === "under") {
        understaffed.push({
          post: post.name,
          shift: shift.label,
          have: assigned.length,
          need: post.brothersRequired,
        });
      }
    }
  }

  // Two posts in one shift. Being on the same post twice is prevented by a
  // unique index, so anything found here is genuinely a conflict.
  const doubleBooked: { name: string; shift: string; posts: string[] }[] = [];
  for (const shift of data.shifts) {
    const perBrother = new Map<string, { name: string; posts: string[] }>();
    for (const post of data.posts) {
      for (const entry of data.byCell.get(`${post.id}:${shift.id}`) ?? []) {
        const found = perBrother.get(entry.brotherId) ?? {
          name: entry.name,
          posts: [],
        };
        found.posts.push(post.name);
        perBrother.set(entry.brotherId, found);
      }
    }
    for (const entry of perBrother.values()) {
      if (entry.posts.length > 1) {
        doubleBooked.push({ name: entry.name, shift: shift.label, posts: entry.posts });
      }
    }
  }

  const assignedIds = new Set(data.assignments.map((row) => row.brotherId));
  const unassigned = data.roster
    .filter((brother) => !assignedIds.has(brother.id))
    .map((brother) => brother.name);

  // Filled means every post has at least its minimum in every shift; extras never count towards it.
  const { required, filled } = rosterFill(
    data.posts.map((post) => ({
      min: post.brothersRequired,
      assigned: data.shifts.map((shift) => (data.byCell.get(`${post.id}:${shift.id}`) ?? []).length),
    })),
  );

  return {
    understaffed,
    overstaffed,
    empty,
    doubleBooked,
    unassigned,
    filled,
    required,
    // Nothing required (every post optional) is filled, not 0%.
    percent: required === 0 ? 100 : Math.round((filled / required) * 100),
  };
}

import "server-only";

import { asc, desc, eq, lt } from "drizzle-orm";

import { db } from "@/lib/db";
import { events, meetingNotes, summerProgress, terms } from "@/lib/db/schema";
import { loadSummerItems } from "@/lib/owned-standards";
import { houseDay } from "@/lib/timeline";

/**
 * The summer being planned: the active term, and the one before it.
 *
 * **Returning is derived, never asked**: the active term's Social Chair is the
 * previous term's. **The window** runs from the previous term's last event to
 * the active term's first; inside it, an admin lands on Summertime Planning.
 */
export async function loadSummerContext() {
  const active = await db.query.terms.findFirst({
    where: eq(terms.isActive, true),
    with: { socialChair: true },
  });
  if (!active) return null;
  const previous = await db.query.terms.findFirst({
    where: lt(terms.startsOn, active.startsOn),
    orderBy: [desc(terms.startsOn)],
    with: { socialChair: true },
  });

  const [previousLast, activeFirst] = await Promise.all([
    previous
      ? db.query.events.findFirst({
          where: eq(events.termId, previous.id),
          orderBy: [desc(events.date)],
          columns: { date: true },
        })
      : null,
    db.query.events.findFirst({
      where: eq(events.termId, active.id),
      orderBy: [asc(events.date)],
      columns: { date: true },
    }),
  ]);
  const today = houseDay();
  const inWindow =
    Boolean(previousLast) && today > previousLast!.date && (!activeFirst || today < activeFirst.date);

  return {
    active,
    previous: previous ?? null,
    returning: Boolean(
      active.socialChairBrotherId && previous?.socialChairBrotherId === active.socialChairBrotherId,
    ),
    inWindow,
  };
}

/** The checklist for a term: every item with its state and its meeting notes. */
export async function loadChecklist(termId: string, returning: boolean) {
  const [progress, notes, operators] = await Promise.all([
    db.query.summerProgress.findMany({ where: eq(summerProgress.termId, termId), with: { owner: true } }),
    db.query.meetingNotes.findMany({
      where: eq(meetingNotes.termId, termId),
      orderBy: [desc(meetingNotes.metOn), desc(meetingNotes.createdAt)],
      with: { brother: true },
    }),
    db.query.users.findMany({ columns: { id: true, name: true, email: true } }),
  ]);
  const who = (id: string | null) => {
    const operator = operators.find((candidate) => candidate.id === id);
    return operator ? (operator.name ?? operator.email) : null;
  };

  const variant = returning ? "RETURNING" : "NEW";
  const items = (await loadSummerItems()).filter((item) => item.for === variant || item.for === "ALL").map((item) => {
    const row = progress.find((candidate) => candidate.itemKey === item.key);
    return {
      ...item,
      done: row?.done ?? false,
      doneAt: row?.doneAt?.toISOString() ?? null,
      doneBy: who(row?.doneByUserId ?? null),
      ownerId: row?.ownerBrotherId ?? null,
      ownerName: row?.owner?.name ?? null,
      notes: notes
        .filter((note) => note.itemKey === item.key)
        .map((note) => ({
          id: note.id,
          metOn: note.metOn,
          notes: note.notes,
          brotherId: note.brotherId,
          brotherName: note.brother?.name ?? null,
        })),
    };
  });
  return { items, done: items.filter((item) => item.done).length, total: items.length };
}

export type ChecklistItem = Awaited<ReturnType<typeof loadChecklist>>["items"][number];

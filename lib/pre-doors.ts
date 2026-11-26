import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { brothers, preDoorsChecks, users } from "@/lib/db/schema";
import { loadRoster, validateRoster } from "@/lib/roster";
import { preDoorsItemsFor } from "@/lib/pre-doors-items";

/**
 * Pre-doors state for one event: the ticked checks with who did them, plus the
 * roster fill derived from the builder rather than ticked.
 *
 * **Ready means every check done and every post filled — nothing less.** The
 * dashboard shows one red-to-green state from this, and a checklist that can
 * read green with an exit route unwalked is worse than none.
 */
export async function loadPreDoors(eventId: string) {
  const [rows, roster] = await Promise.all([
    db
      .select({
        itemKey: preDoorsChecks.itemKey,
        checkedAt: preDoorsChecks.checkedAt,
        brotherName: brothers.name,
        operator: users.name,
        operatorEmail: users.email,
      })
      .from(preDoorsChecks)
      .innerJoin(brothers, eq(brothers.id, preDoorsChecks.brotherId))
      .leftJoin(users, eq(users.id, preDoorsChecks.checkedByUserId))
      .where(eq(preDoorsChecks.eventId, eventId)),
    loadRoster(eventId),
  ]);
  const checklist = await preDoorsItemsFor(eventId);

  const items = checklist.items.map((item) => {
    const row = rows.find((candidate) => candidate.itemKey === item.key);
    return {
      ...item,
      done: Boolean(row),
      brotherName: row?.brotherName ?? null,
      checkedAt: row?.checkedAt.toISOString() ?? null,
      checkedBy: row ? (row.operator ?? row.operatorEmail ?? null) : null,
    };
  });

  const { filled, required } = validateRoster(roster);
  const rosterComplete = required > 0 && filled >= required;

  const onTonight = new Set(roster.assignments.map((row) => row.brotherId));
  const picker = [...roster.roster]
    .map((brother) => ({
      id: brother.id,
      name: brother.name,
      onTonight: onTonight.has(brother.id),
    }))
    .sort(
      (a, b) =>
        Number(b.onTonight) - Number(a.onTonight) || a.name.localeCompare(b.name),
    );

  // A roster this event has hidden neither counts nor blocks.
  const rosterCounts = !checklist.rosterHidden;
  const done = items.filter((item) => item.done).length + Number(rosterCounts && rosterComplete);
  const total = items.length + Number(rosterCounts);

  return {
    items,
    roster: { filled, required, complete: rosterComplete, hidden: checklist.rosterHidden },
    own: checklist.own,
    brothers: picker,
    done,
    total,
    ready: done === total,
  };
}

export type PreDoorsState = Awaited<ReturnType<typeof loadPreDoors>>;

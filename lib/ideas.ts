import "server-only";

import { asc, eq, inArray } from "drizzle-orm";

import { db as appDb } from "@/lib/db";
import { footprintChairRemovals, ideas, terms } from "@/lib/db/schema";
import { parseFootprints } from "@/lib/footprints";
import { chainWithKnown, chairsFromIdeas, finishedFromChairs, ideasFromChairs, keysOfMissingChairs, newIdeaValues, planReconcile, refreshValues, suspiciousEmpty, type ChainChair } from "@/lib/ideas-reconcile";
import { IDEA_SEED } from "@/lib/seed-data/idea-seed";
import { suggestTags } from "@/lib/idea-tags";

/** The app's own client, or a script's for another environment — as in lib/backup. */
type Client = typeof appDb;

export type ReconcileResult =
  | { ok: true; inserted: number; refreshed: number; left: string[]; missingChairs: string[] }
  | { ok: false; reason: string };

/**
 * Bring the board in line with the Manual's Footprints table. Called after
 * every sync that changes the Manual, and by `npm run db:reseed-ideas`.
 *
 * A new idea takes its first status and tags from `IDEA_SEED` if listed there,
 * else starts OPEN and untagged. Nothing the app owns — status, tags, plan,
 * owner — is ever overwritten by a sync.
 */
export async function reconcileIdeas(markdown: string, db: Client = appDb): Promise<ReconcileResult> {
  const parsed = parseFootprints(markdown);
  if (!parsed.ok) return parsed;
  const found = ideasFromChairs(parsed.chairs);

  const existing = await db.query.ideas.findMany({
    columns: { key: true, source: true, inManual: true, status: true, mergedIntoKey: true, chair: true, chairClass: true, reign: true },
  });
  if (suspiciousEmpty(found, existing)) {
    return { ok: false, reason: "The Footprints table parsed with no ideas, where the board had some. The board was kept." };
  }
  const plan = planReconcile(found, existing, finishedFromChairs(parsed.chairs, (key) => IDEA_SEED[key]?.status === "DONE"));

  // A chair whose row is missing keeps his place and his ideas until his removal is recorded in Sync review.
  const removals = await db.query.footprintChairRemovals.findMany({ columns: { chair: true } });
  const chain = chainWithKnown(parsed.chairs, chairsFromIdeas(existing.filter((idea) => idea.source === "MANUAL")), removals.map((row) => row.chair));
  const kept = keysOfMissingChairs(existing, chain.missing);
  const leave = plan.leave.filter((key) => !kept.has(key));
  // His row is back: a later disappearance asks again.
  if (chain.stale.length > 0) await db.delete(footprintChairRemovals).where(inArray(footprintChairRemovals.chair, chain.stale));

  const termIds = new Map(
    (await db.query.terms.findMany({ columns: { id: true, label: true } })).map((term) => [term.label, term.id]),
  );

  const now = new Date();
  const areaRules = await db.query.ideaAreas.findMany({ columns: { name: true, keywords: true } });
  for (const idea of plan.insert) {
    const seed = IDEA_SEED[idea.key];
    const arriving = newIdeaValues(seed, suggestTags(idea.title, idea.description, areaRules));
    await db.insert(ideas).values({
      key: idea.key,
      source: "MANUAL",
      title: idea.title,
      description: idea.description || null,
      chair: idea.chair,
      chairClass: idea.chairClass,
      reign: idea.reign,
      inManual: true,
      ...arriving,
      doneTermId: seed?.doneTerm ? (termIds.get(seed.doneTerm) ?? null) : null,
    });
  }
  for (const idea of plan.insertDone) {
    const seed = IDEA_SEED[idea.key];
    await db.insert(ideas).values({
      key: idea.key,
      source: "MANUAL",
      title: idea.title,
      description: idea.description || null,
      chair: idea.chair,
      chairClass: idea.chairClass,
      reign: idea.reign,
      inManual: false,
      status: "DONE",
      kind: seed?.kind ?? null,
      areas: seed?.areas ?? [],
      doneTermId: seed?.doneTerm ? (termIds.get(seed.doneTerm) ?? null) : null,
    });
  }
  for (const idea of plan.refresh) {
    await db.update(ideas).set(refreshValues(idea, now)).where(eq(ideas.key, idea.key));
  }
  if (leave.length > 0) {
    await db.update(ideas).set({ inManual: false, updatedAt: now }).where(inArray(ideas.key, leave));
  }
  return { ok: true, inserted: plan.insert.length + plan.insertDone.length, refreshed: plan.refresh.length, left: leave, missingChairs: chain.missing.map((chair) => chair.name) };
}

/** Every idea still on the board, with the term labels it carries. */
export async function loadIdeas() {
  const [rows, allTerms, people] = await Promise.all([
    appDb.query.ideas.findMany({ orderBy: [asc(ideas.createdAt), asc(ideas.title)] }),
    appDb.query.terms.findMany({ columns: { id: true, label: true }, orderBy: [asc(terms.startsOn)] }),
    appDb.query.users.findMany({ columns: { id: true, name: true, email: true } }),
  ]);
  const who = (id: string | null) => {
    const person = people.find((user) => user.id === id);
    return person ? (person.name ?? person.email) : null;
  };
  const label = (id: string | null) => allTerms.find((term) => term.id === id)?.label ?? null;
  return rows
    .filter((row) => !row.mergedIntoKey)
    .map((row) => ({
      ...row,
      plannedTerm: label(row.plannedTermId),
      doneTerm: label(row.doneTermId),
      /** Who said what became of it once it left the Manual. */
      settledBy: who(row.settledByUserId),
      settledAt: row.settledAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt?.toISOString() ?? null,
    }));
}

export type BoardIdea = Awaited<ReturnType<typeof loadIdeas>>[number];

/** The chain the board shows: the table's chairs, and every chair it knows whose row is missing and not removed on purpose. */
export async function chainFor(parsed: { ok: true; chairs: ChainChair[] } | { ok: false }, known: { chair: string | null; chairClass: string | null; reign: string | null; source: "MANUAL" | "APP" }[], db: Client = appDb) {
  const removals = await db.query.footprintChairRemovals.findMany({ columns: { chair: true } });
  const fromBoard = chairsFromIdeas(known.filter((idea) => idea.source === "MANUAL"));
  return chainWithKnown(parsed.ok ? parsed.chairs : fromBoard, fromBoard, removals.map((row) => row.chair)).chairs;
}

import type { FootprintChair } from "@/lib/footprints";

/*
 * What a sync of the Manual does to the board. Pure, so `npm run check:ideas`
 * can walk every case without a database.
 */

type Status = "OPEN" | "PLANNED" | "IN_PROGRESS" | "DONE" | "DROPPED";

export type ExistingIdea = {
  key: string;
  source: "MANUAL" | "APP";
  inManual: boolean;
  status: Status;
  mergedIntoKey: string | null;
  /** How it was settled once it left the Manual: DONE, RENAMED or DROPPED. */
  settledAs?: string | null;
};

export type ParsedIdea = {
  key: string;
  title: string;
  description: string;
  chair: string;
  chairClass: string | null;
  reign: string | null;
};

export function ideasFromChairs(chairs: FootprintChair[]): ParsedIdea[] {
  const seen = new Set<string>();
  const out: ParsedIdea[] = [];
  for (const chair of chairs) {
    for (const idea of chair.unfinished) {
      // Two chairs listing the same title is one idea; the earlier row keeps it.
      if (seen.has(idea.key)) continue;
      seen.add(idea.key);
      out.push({ ...idea, chair: chair.name, chairClass: chair.chairClass, reign: chair.reign });
    }
  }
  return out;
}

/**
 * - In the Manual and new to the board: **insert**.
 * - In the Manual and on the board: **refresh** its text; mark it in the Manual.
 * - On the board as from the Manual, and no longer in it: **leave** it —
 *   mark it out of the Manual and keep everything else. What that means is
 *   decided by `needsMatch`, not here: a DONE idea leaving is the intended
 *   flow (the chair moved it to his footprint); anything else is flagged.
 * - APP ideas are never touched by a sync.
 */
export function planReconcile(parsed: ParsedIdea[], existing: ExistingIdea[], finished: ParsedIdea[] = []) {
  const onBoard = new Map(existing.map((idea) => [idea.key, idea]));
  const inManual = new Set(parsed.map((idea) => idea.key));
  return {
    insert: parsed.filter((idea) => !onBoard.has(idea.key)),
    /** Finished and already moved to a footprint, never on this board: inserted DONE. */
    insertDone: finished.filter((idea) => !onBoard.has(idea.key) && !inManual.has(idea.key)),
    refresh: parsed.filter((idea) => onBoard.has(idea.key)),
    leave: existing
      .filter((idea) => idea.source === "MANUAL" && idea.inManual && !inManual.has(idea.key))
      .map((idea) => idea.key),
  };
}

/**
 * Ideas known to be done that a chair has already moved to his footprint.
 *
 * On a board that held them before the move, the leave rule above keeps them
 * as DONE. A board built after the move — a fresh database — would never see
 * them at all: they are in no Unfinished cell to insert. So an idea the caller
 * knows is DONE (`isDone`, the seed's confirmed statuses) is read from the
 * footprint cell and inserted as it would have been left: DONE, out of the
 * Unfinished column, credited to that chair.
 */
export function finishedFromChairs(chairs: FootprintChair[], isDone: (key: string) => boolean): ParsedIdea[] {
  return chairs.flatMap((chair) =>
    chair.finished
      .filter((idea) => isDone(idea.key))
      .map((idea) => ({ ...idea, chair: chair.name, chairClass: chair.chairClass, reign: chair.reign })),
  );
}

/**
 * Left the Manual without being finished or dropped, and not yet matched to a
 * new title: probably renamed. The board flags it so its status is carried
 * across by hand rather than lost. A DONE idea that leaves is not flagged —
 * every chair who finishes one moves it to his footprint.
 */
export function needsMatch(idea: ExistingIdea) {
  return (
    idea.source === "MANUAL" &&
    !idea.inManual &&
    !idea.mergedIntoKey &&
    !idea.settledAs &&
    idea.status !== "DONE" &&
    idea.status !== "DROPPED"
  );
}

/**
 * The chain as the board's own rows remember it, for when the Footprints table
 * cannot be read: each chair once, in the order the board met them, with the
 * class and reign his ideas carry. Nobody vanishes because of a parse failure.
 */
export function chairsFromIdeas(ideas: { chair: string | null; chairClass: string | null; reign: string | null }[]) {
  const seen = new Map<string, { name: string; chairClass: string | null; reign: string | null }>();
  for (const idea of ideas) {
    if (!idea.chair || seen.has(idea.chair)) continue;
    seen.set(idea.chair, { name: idea.chair, chairClass: idea.chairClass, reign: idea.reign });
  }
  return [...seen.values()];
}

/**
 * A sync that suddenly finds no ideas where the board held some is a broken
 * parse, not a Manual emptied overnight. It is refused, and the board kept.
 */
export function suspiciousEmpty(parsed: ParsedIdea[], existing: ExistingIdea[]) {
  return parsed.length === 0 && existing.some((idea) => idea.source === "MANUAL" && idea.inManual);
}

/*
 * What `db:restore` puts back onto an idea that already exists under its key —
 * as every idea does once a sync or `db:reseed-ideas` has rebuilt the board
 * under new ids. Only the chair's decisions come back: the title and
 * description belong to the Manual and rebuild themselves. `doneTermId` rides
 * with `status`, as it does in `updateIdea`, or a DONE would come back
 * uncredited.
 */
export type RestorableIdea = {
  key: string;
  title: string;
  status: Status;
  plannedTermId: string | null;
  doneTermId: string | null;
  note: string | null;
  /** The chair's tags and assignments: decisions too, never the Manual's. */
  kind: "SPECTACLE" | "SYSTEM" | null;
  areas: string[];
  ownerBrotherId: string | null;
  targetEventId: string | null;
  updatedByUserId: string | null;
  updatedAt: Date | null;
  /** Tags a person confirmed: a decision like status. Absent from a backup taken before they were kept. */
  tagsConfirmedAt?: Date | null;
  tagsConfirmedByUserId?: string | null;
};

const RESTORED = [
  "status",
  "plannedTermId",
  "doneTermId",
  "note",
  "kind",
  "areas",
  "ownerBrotherId",
  "targetEventId",
  "updatedByUserId",
  "updatedAt",
  "tagsConfirmedAt",
  "tagsConfirmedByUserId",
] as const;

/** When a person last decided something about the idea: a status or plan change, or its tags confirmed. */
const decidedAt = (idea: RestorableIdea) => Math.max(idea.updatedByUserId ? (idea.updatedAt?.getTime() ?? 0) : 0, idea.tagsConfirmedAt?.getTime() ?? 0);

const same = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date
    ? a.getTime() === b.getTime()
    : Array.isArray(a) && Array.isArray(b)
      ? JSON.stringify(a) === JSON.stringify(b)
      : a === b;

export function planIdeaRestore(fromFile: RestorableIdea[], existing: RestorableIdea[]) {
  const byKey = new Map(existing.map((idea) => [idea.key, idea]));
  const overwrite: { key: string; title: string; was: Status; set: Pick<RestorableIdea, (typeof RESTORED)[number]> }[] = [];

  for (const saved of fromFile) {
    const now = byKey.get(saved.key);
    // Nothing there to overwrite, or nothing a person decided in the backup: a
    // status or plan they set, or tags they confirmed.
    if (!now || decidedAt(saved) === 0) continue;
    // A decision made after the backup was taken wins. A sync's updatedAt does
    // not count as one: it never sets updatedByUserId or confirms tags.
    const newer = decidedAt(now) === 0 || decidedAt(saved) > decidedAt(now);
    // A field the backup does not carry — one written before it was restorable —
    // is neither a difference nor something to write.
    const fields = RESTORED.filter((field) => saved[field] !== undefined);
    if (!newer || fields.every((field) => same(saved[field], now[field]))) continue;

    overwrite.push({
      key: saved.key,
      title: now.title,
      was: now.status,
      set: Object.fromEntries(fields.map((field) => [field, saved[field]])) as Pick<RestorableIdea, (typeof RESTORED)[number]>,
    });
  }
  return overwrite;
}

/**
 * The term a chair's work is credited to: his last reign, as the terms are
 * labelled — a reign ending "YYYY-YYYY" is "YYYY-YY" for the last of them. Null when the reign is not
 * written as years.
 */
export function creditedTermLabel(reign: string | null) {
  const years = [...(reign ?? "").matchAll(/(\d{4})\s*[-–]\s*(\d{4})/g)].at(-1);
  return years ? `${years[1]}-${years[2].slice(2)}` : null;
}

/**
 * What to pre-select for an idea that left the Manual: Done, when it now sits
 * in a chair's Footprint cell — the chair finished it and moved it there, as
 * with the Setup Photos Repository. Otherwise nothing: the chair decides.
 */
export function suggestSettlement(key: string, chairs: FootprintChair[]): "DONE" | null {
  return chairs.some((chair) => chair.finished.some((idea) => idea.key === key)) ? "DONE" : null;
}

/**
 * A new idea as it arrives. The seed's status is a person's (the chair reviewed
 * it), so it is kept; the seed's tags were only proposed, so like the rules'
 * suggestion for anything else, they arrive suggested until a person confirms
 * them. Anything not seeded arrives OPEN. Nothing is taken from another idea:
 * an entry split from an old one, or one that replaced it, starts afresh, and a
 * rename carries status only when a person says it was one.
 */
export function newIdeaValues(
  seed: { status: Status; kind: "SPECTACLE" | "SYSTEM" | null; areas: string[] } | undefined,
  suggestion: { kind: "SPECTACLE" | "SYSTEM"; areas: string[] },
) {
  return seed
    ? { status: seed.status, kind: seed.kind, areas: seed.areas, tagsConfirmedAt: null }
    : { status: "OPEN" as const, kind: suggestion.kind, areas: suggestion.areas, tagsConfirmedAt: null };
}

/** The ideas from one chair's Footprints whose tags wait for a person: what "Confirm all" confirms. */
export function suggestedFrom<T extends { chair: string | null; tagsConfirmedAt: Date | null }>(ideas: T[], chair: string) {
  return ideas.filter((idea) => idea.chair === chair && idea.tagsConfirmedAt === null);
}

/** A person's tags: saved with who and when, so the board stops calling them suggested. */
export function confirmedBy(userId: string | null, now: Date) {
  return { tagsConfirmedAt: now, tagsConfirmedByUserId: userId };
}

/**
 * What a sync writes on an idea the Manual still has: its text and whose it
 * is, never its status, tags or plan. Rewording an entry changes only its text.
 */
export function refreshValues(idea: ParsedIdea, now: Date) {
  return { title: idea.title, description: idea.description || null, chair: idea.chair, chairClass: idea.chairClass, reign: idea.reign, inManual: true, updatedAt: now };
}

export type ChainChair = { name: string; chairClass: string | null; reign: string | null };

/**
 * The chain as the board shows it: the Footprints table's chairs, and every
 * chair the board knows from the Manual whose row is missing, unless his
 * removal was recorded. A missing chair keeps his place, after the nearest
 * earlier chair in the order the board met them; a chair whose row is back
 * clears his removal (`stale`). A blank line typed into the table costs
 * nothing; a removal on purpose takes one recorded click in Sync review.
 */
export function chainWithKnown(parsed: ChainChair[], known: ChainChair[], removed: string[]) {
  const inTable = new Set(parsed.map((chair) => chair.name));
  const removedSet = new Set(removed);
  const chairs: (ChainChair & { missing: boolean })[] = parsed.map(({ name, chairClass, reign }) => ({ name, chairClass, reign, missing: false }));
  const missing: ChainChair[] = [];
  known.forEach((chair, index) => {
    if (inTable.has(chair.name) || removedSet.has(chair.name) || missing.some((m) => m.name === chair.name)) return;
    missing.push(chair);
    let at = 0;
    for (let i = index - 1; i >= 0; i--) {
      const before = chairs.findIndex((c) => c.name === known[i].name);
      if (before >= 0) {
        at = before + 1;
        break;
      }
    }
    chairs.splice(at, 0, { name: chair.name, chairClass: chair.chairClass, reign: chair.reign, missing: true });
  });
  const stale = removed.filter((name) => inTable.has(name));
  return { chairs, missing, stale };
}

/** The ideas a missing chair's row carried: left as they are until his removal is recorded. */
export function keysOfMissingChairs(existing: { key: string; chair: string | null }[], missing: ChainChair[]) {
  const names = new Set(missing.map((chair) => chair.name));
  return new Set(existing.filter((idea) => idea.chair !== null && names.has(idea.chair)).map((idea) => idea.key));
}

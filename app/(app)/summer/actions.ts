"use server";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { brothers, events, ideaAreas, ideas, meetingNotes, summerProgress, termPlans, terms } from "@/lib/db/schema";
import { ideaKey } from "@/lib/footprints";
import { confirmedBy, creditedTermLabel, suggestedFrom } from "@/lib/ideas-reconcile";
import { loadSummerItems } from "@/lib/owned-standards";
import { PLAN_SECTIONS } from "@/lib/seed-data/summer-items";
import { DEFAULT_TARGETS, loadDefaultCalendar } from "@/lib/plan";
import { requireAdmin } from "@/lib/session";

export type IdeaResult = { ok: true } | { ok: false; error: string };

const by = (admin: { id: string }) => (admin.id !== "preview" ? admin.id : null);

function done(): IdeaResult {
  revalidatePath("/summer", "layout");
  return { ok: true };
}

async function activeTerm() {
  return db.query.terms.findFirst({ where: eq(terms.isActive, true), with: { socialChair: true } });
}

const status = z.enum(["OPEN", "PLANNED", "IN_PROGRESS", "DONE", "DROPPED"]);
const kind = z.enum(["SPECTACLE", "SYSTEM"]).nullable();
// The chair's list of areas is data (`idea_area`): each chosen area is checked against it.
const areas = z.array(z.string().trim().min(1).max(30)).max(8);

/** Null when every area is on the chair's list; otherwise the sentence to show. */
async function unknownArea(names: string[]) {
  if (names.length === 0) return null;
  const known = new Set((await db.query.ideaAreas.findMany({ columns: { name: true } })).map((area) => area.name));
  const missing = names.find((name) => !known.has(name));
  return missing ? `"${missing}" is not an area yet. Add it first.` : null;
}

/**
 * Adopt an idea into this term's plan: PLANNED, against the active term. The
 * plan's Innovations section is exactly the ideas planned for its term, so
 * adopting here is adding there — one record, not two to keep in step.
 */
export async function adoptIdea(key: string, eventId: string | null = null): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const term = await activeTerm();
  if (!term) return { ok: false, error: "No active term to plan it for." };
  if (eventId) {
    const event = await db.query.events.findFirst({ where: eq(events.id, eventId), columns: { termId: true } });
    if (event?.termId !== term.id) return { ok: false, error: "Pick an event in the active term." };
  }
  const idea = await db.query.ideas.findFirst({ where: eq(ideas.key, z.string().min(1).parse(key)) });
  if (!idea) return { ok: false, error: "Idea not found." };
  if (idea.status === "DONE") return { ok: false, error: "That idea is already done." };
  await db
    .update(ideas)
    .set({
      status: "PLANNED",
      plannedTermId: term.id,
      // Against the event the generator drew it for; an adoption from the board keeps any it had.
      ...(eventId ? { targetEventId: eventId } : {}),
      updatedByUserId: by(admin),
      updatedAt: new Date(),
    })
    .where(eq(ideas.key, idea.key));
  return done();
}

const update = z.object({
  key: z.string().min(1),
  status,
  kind,
  areas,
  note: z.string().trim().max(500).nullable(),
});

/**
 * Status and tags. Marking an idea DONE credits the active term with it, unless
 * a term already holds the credit; moving it off DONE takes the credit back.
 */
export async function updateIdea(input: z.input<typeof update>): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = update.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const idea = await db.query.ideas.findFirst({ where: eq(ideas.key, parsed.data.key) });
  if (!idea) return { ok: false, error: "Idea not found." };
  const unknown = await unknownArea(parsed.data.areas);
  if (unknown) return { ok: false, error: unknown };
  const term = await activeTerm();

  const doneTermId =
    parsed.data.status === "DONE" ? (idea.doneTermId ?? term?.id ?? null) : null;
  const plannedTermId =
    parsed.data.status === "OPEN" || parsed.data.status === "DROPPED" ? null : idea.plannedTermId;
  await db
    .update(ideas)
    .set({
      status: parsed.data.status,
      kind: parsed.data.kind,
      areas: parsed.data.areas,
      note: parsed.data.note || null,
      doneTermId,
      plannedTermId,
      // Saved by a person: the tags are theirs now, confirmed.
      ...confirmedBy(by(admin), new Date()),
      updatedByUserId: by(admin),
      updatedAt: new Date(),
    })
    .where(eq(ideas.key, idea.key));
  return done();
}

const add = z.object({
  title: z.string().trim().min(3, "Give it a title.").max(120),
  description: z.string().trim().max(1000).nullable(),
  kind,
  areas,
});

/**
 * A chair's own idea. App-owned until he writes it into his Footprints row at
 * handover; credited to the active term's Social Chair.
 */
export async function addIdea(input: z.input<typeof add>): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = add.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const key = ideaKey(parsed.data.title);
  if (!key) return { ok: false, error: "Give it a title with letters in it." };
  const clash = await db.query.ideas.findFirst({ where: eq(ideas.key, key), columns: { title: true } });
  if (clash) return { ok: false, error: `"${clash.title}" is already on the board.` };
  const unknown = await unknownArea(parsed.data.areas);
  if (unknown) return { ok: false, error: unknown };
  const term = await activeTerm();
  await db.insert(ideas).values({
    key,
    source: "APP",
    title: parsed.data.title,
    description: parsed.data.description || null,
    chair: term?.socialChair ? `Br. ${term.socialChair.name}` : null,
    chairClass: term?.socialChair?.gradClass ?? null,
    reign: term?.label ?? null,
    kind: parsed.data.kind,
    areas: parsed.data.areas,
    ...confirmedBy(by(admin), new Date()),
    updatedByUserId: by(admin),
  });
  return done();
}

/** One click: the suggested tags are right. Kept with who and when. */
export async function confirmTags(key: string): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = z.string().min(1).max(200).safeParse(key);
  if (!parsed.success) return { ok: false, error: "Idea not found." };
  const idea = await db.query.ideas.findFirst({ where: eq(ideas.key, parsed.data), columns: { key: true, tagsConfirmedAt: true } });
  if (!idea) return { ok: false, error: "Idea not found." };
  if (idea.tagsConfirmedAt) return { ok: false, error: "Its tags are already confirmed." };
  await db
    .update(ideas)
    .set({ ...confirmedBy(by(admin), new Date()), updatedByUserId: by(admin), updatedAt: new Date() })
    .where(eq(ideas.key, idea.key));
  return done();
}

/** One chair's suggested tags, all confirmed at once: each recorded as if confirmed one by one. */
export async function confirmAllTags(chair: string): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = z.string().trim().min(1).max(200).safeParse(chair);
  if (!parsed.success) return { ok: false, error: "Choose a chair." };
  const waiting = suggestedFrom(await db.query.ideas.findMany({ columns: { key: true, chair: true, tagsConfirmedAt: true } }), parsed.data);
  if (waiting.length === 0) return { ok: false, error: "None of this chair's ideas has tags waiting." };
  const now = new Date();
  await db
    .update(ideas)
    .set({ ...confirmedBy(by(admin), now), updatedByUserId: by(admin), updatedAt: now })
    .where(and(inArray(ideas.key, waiting.map((idea) => idea.key)), isNull(ideas.tagsConfirmedAt)));
  return done();
}

const newArea = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Name the area.")
  .max(30)
  .regex(/^[a-z][a-z &'-]*$/, "An area is a word or two, like coat check.");

/** A new area on the chair's list, for every idea from now on. */
export async function addIdeaArea(name: string): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = newArea.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const count = (await db.query.ideaAreas.findMany({ columns: { name: true } })).length;
  const inserted = await db
    .insert(ideaAreas)
    .values({ name: parsed.data, sortOrder: count, createdByUserId: by(admin) })
    .onConflictDoNothing()
    .returning({ name: ideaAreas.name });
  if (inserted.length === 0) return { ok: false, error: `"${parsed.data}" is already an area.` };
  return done();
}

/**
 * An idea that left the Manual unfinished was renamed: carry its status, tags,
 * plan and note to the new title, and retire the old key. Nothing is lost, and
 * the new title is not seen as new.
 */
export async function matchRename(oldKey: string, newKey: string): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const [from, to] = await Promise.all([
    db.query.ideas.findFirst({ where: eq(ideas.key, z.string().min(1).parse(oldKey)) }),
    db.query.ideas.findFirst({ where: eq(ideas.key, z.string().min(1).parse(newKey)) }),
  ]);
  if (!from || !to) return { ok: false, error: "Idea not found." };
  if (from.key === to.key) return { ok: false, error: "Pick the idea's new title." };
  await db
    .update(ideas)
    .set({
      status: from.status,
      kind: from.kind ?? to.kind,
      areas: from.areas.length > 0 ? from.areas : to.areas,
      tagsConfirmedAt: from.tagsConfirmedAt ?? to.tagsConfirmedAt,
      tagsConfirmedByUserId: from.tagsConfirmedAt ? from.tagsConfirmedByUserId : to.tagsConfirmedByUserId,
      plannedTermId: from.plannedTermId,
      doneTermId: from.doneTermId,
      ownerBrotherId: from.ownerBrotherId,
      targetEventId: from.targetEventId,
      note: from.note ?? to.note,
      updatedByUserId: by(admin),
      updatedAt: new Date(),
    })
    .where(eq(ideas.key, to.key));
  await db
    .update(ideas)
    .set({ mergedIntoKey: to.key, updatedByUserId: by(admin), updatedAt: new Date() })
    .where(eq(ideas.key, from.key));
  return done();
}

const settle = z.discriminatedUnion("as", [
  z.object({ key: z.string().min(1).max(200), as: z.literal("DONE") }),
  z.object({ key: z.string().min(1).max(200), as: z.literal("RENAMED"), to: z.string().min(1).max(200) }),
  z.object({ key: z.string().min(1).max(200), as: z.literal("DROPPED"), reason: z.string().trim().min(8, "Say why in a line: it is kept with the idea.").max(200) }),
]);

/**
 * An idea that left a chair's Unfinished column, settled by a person rather
 * than guessed: done (credited to that chair's term), renamed to a new entry
 * (status, plan and history carried across), or dropped with a reason. Who
 * chose and when is kept on the idea.
 */
export async function settleIdea(input: z.input<typeof settle>): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = settle.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const idea = await db.query.ideas.findFirst({ where: eq(ideas.key, parsed.data.key) });
  if (!idea) return { ok: false, error: "Idea not found." };
  if (idea.settledAs || idea.mergedIntoKey) return { ok: false, error: "That idea is already settled." };
  const stamp = { settledAs: parsed.data.as, settledByUserId: by(admin), settledAt: new Date(), updatedByUserId: by(admin), updatedAt: new Date() };

  if (parsed.data.as === "RENAMED") {
    const moved = await matchRename(idea.key, parsed.data.to);
    if (!moved.ok) return moved;
    await db.update(ideas).set(stamp).where(eq(ideas.key, idea.key));
    return done();
  }
  if (parsed.data.as === "DONE") {
    const label = creditedTermLabel(idea.reign);
    const term = label ? await db.query.terms.findFirst({ where: eq(terms.label, label), columns: { id: true } }) : null;
    await db.update(ideas).set({ ...stamp, status: "DONE", doneTermId: term?.id ?? idea.doneTermId }).where(eq(ideas.key, idea.key));
    return done();
  }
  await db.update(ideas).set({ ...stamp, status: "DROPPED", settledReason: parsed.data.reason }).where(eq(ideas.key, idea.key));
  return done();
}

/* ── The summer checklist ─────────────────────────────────────────────── */

/** Writes to a past term's checklist are refused: it is the record of that summer. */
async function writableTerm(termId: string) {
  const term = await db.query.terms.findFirst({ where: eq(terms.id, z.string().min(1).parse(termId)) });
  if (!term) return { ok: false as const, error: "Term not found." };
  if (!term.isActive) return { ok: false as const, error: "Past terms are read-only. Switch to the active term." };
  return { ok: true as const, term };
}

const itemKeyOk = async (key: string) => (await loadSummerItems()).some((item) => item.key === key);

async function upsertProgress(termId: string, itemKey: string, values: Partial<typeof summerProgress.$inferInsert>) {
  await db
    .insert(summerProgress)
    .values({ termId, itemKey, ...values })
    .onConflictDoUpdate({ target: [summerProgress.termId, summerProgress.itemKey], set: values });
}

export async function setSummerItem(termId: string, itemKey: string, isDone: boolean): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const term = await writableTerm(termId);
  if (!term.ok) return term;
  if (!(await itemKeyOk(itemKey))) return { ok: false, error: "Unknown checklist item." };
  await upsertProgress(term.term.id, itemKey, {
    done: isDone,
    doneAt: isDone ? new Date() : null,
    doneByUserId: isDone ? by(admin) : null,
  });
  return done();
}

export async function setSummerOwner(termId: string, itemKey: string, brotherId: string | null): Promise<IdeaResult> {
  await requireAdmin();
  const term = await writableTerm(termId);
  if (!term.ok) return term;
  if (!(await itemKeyOk(itemKey))) return { ok: false, error: "Unknown checklist item." };
  if (brotherId) {
    const brother = await db.query.brothers.findFirst({ where: eq(brothers.id, brotherId), columns: { active: true } });
    if (!brother?.active) return { ok: false, error: "That brother is not on the active roster." };
  }
  await upsertProgress(term.term.id, itemKey, { ownerBrotherId: brotherId });
  return done();
}

const note = z.object({
  id: z.string().min(1).nullable(),
  termId: z.string().min(1),
  itemKey: z.string().min(1).max(80),
  brotherId: z.string().min(1).nullable(),
  metOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Give the date you met."),
  notes: z.string().trim().min(1, "Write what was said.").max(4000),
});

/**
 * A meeting's notes, attributed to the brother met and dated. They appear in
 * the plan under the section the meeting concerns.
 */
export async function saveMeetingNote(input: z.input<typeof note>): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = note.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await itemKeyOk(parsed.data.itemKey))) return { ok: false, error: "Unknown meeting." };
  const term = await writableTerm(parsed.data.termId);
  if (!term.ok) return term;
  const { id, ...values } = parsed.data;
  if (id) {
    // Scoped to the term: a past summer's note cannot be edited through this one.
    await db
      .update(meetingNotes)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(meetingNotes.id, id), eq(meetingNotes.termId, term.term.id)));
  } else {
    await db.insert(meetingNotes).values({ ...values, createdByUserId: by(admin) });
  }
  return done();
}

export async function deleteMeetingNote(id: string, termId: string): Promise<IdeaResult> {
  await requireAdmin();
  const term = await writableTerm(termId);
  if (!term.ok) return term;
  await db
    .delete(meetingNotes)
    .where(and(eq(meetingNotes.id, z.string().min(1).parse(id)), eq(meetingNotes.termId, term.term.id)));
  return done();
}

/* ── The plan ─────────────────────────────────────────────────────────── */

const SECTION_KEYS = PLAN_SECTIONS.map((section) => section.key) as [string, ...string[]];

/** Upsert the term's plan with whatever changed; the first edit creates it with the defaults. */
async function savePlan(termId: string, admin: { id: string }, patch: Partial<typeof termPlans.$inferInsert>) {
  const current = await db.query.termPlans.findFirst({ where: eq(termPlans.termId, termId) });
  const stamp = { updatedByUserId: by(admin), updatedAt: new Date() };
  if (current) {
    await db.update(termPlans).set({ ...patch, ...stamp }).where(eq(termPlans.id, current.id));
  } else {
    await db.insert(termPlans).values({
      termId,
      calendar: await loadDefaultCalendar(),
      targets: DEFAULT_TARGETS,
      ...patch,
      ...stamp,
    });
  }
}

/** One section's text. Autosaved as the chair types; light markdown, never HTML. */
export async function savePlanSection(termId: string, key: string, text: string): Promise<IdeaResult> {
  const admin = await requireAdmin();
  if (!z.enum(SECTION_KEYS).safeParse(key).success) return { ok: false, error: "That section does not exist." };
  const parsed = z.object({ key: z.enum(SECTION_KEYS), text: z.string().max(20_000) }).safeParse({ key, text });
  if (!parsed.success) return { ok: false, error: "Not saved: a section holds up to 20,000 characters." };
  const term = await writableTerm(termId);
  if (!term.ok) return term;
  /*
   * Merged in the database, one key at a time. Reading the whole object and
   * writing it back let two devices, each editing a different section, wipe
   * each other while both said "Saved".
   */
  const one = JSON.stringify({ [parsed.data.key]: parsed.data.text });
  await db
    .insert(termPlans)
    .values({
      termId: term.term.id,
      calendar: await loadDefaultCalendar(),
      targets: DEFAULT_TARGETS,
      sections: { [parsed.data.key]: parsed.data.text },
      updatedByUserId: by(admin),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: termPlans.termId,
      set: {
        sections: sql`coalesce(${termPlans.sections}, '{}'::jsonb) || ${one}::jsonb`,
        updatedByUserId: by(admin),
        updatedAt: new Date(),
      },
    });
  return done();
}

const calendarRow = z.object({
  slot: z.string().trim().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  theme: z.string().trim().max(120),
  themeFixed: z.boolean(),
  floors: z.enum(["ONE", "TWO"]),
  type: z.enum(["PARTY", "DARTY"]),
  eventId: z.null(),
});

export async function savePlanCalendar(termId: string, rows: z.input<typeof calendarRow>[]): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = z.array(calendarRow).max(30).safeParse(rows);
  if (!parsed.success) return { ok: false, error: "A calendar row is not right: every slot needs a name." };
  const term = await writableTerm(termId);
  if (!term.ok) return term;
  await savePlan(term.term.id, admin, { calendar: parsed.data });
  return done();
}

const targetRow = z.object({
  metric: z.string().trim().min(1, "Name the metric.").max(80),
  target: z.string().trim().max(80),
  custom: z.boolean(),
});

export async function savePlanTargets(termId: string, rows: z.input<typeof targetRow>[]): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const parsed = z.array(targetRow).max(20).safeParse(rows);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const term = await writableTerm(termId);
  if (!term.ok) return term;
  await savePlan(term.term.id, admin, { targets: parsed.data });
  return done();
}

/** An adopted idea's owner and target event, for the plan's Innovations section. */
export async function setInnovation(
  key: string,
  values: { ownerBrotherId: string | null; targetEventId: string | null },
): Promise<IdeaResult> {
  const admin = await requireAdmin();
  const idea = await db.query.ideas.findFirst({ where: eq(ideas.key, z.string().min(1).parse(key)) });
  if (!idea?.plannedTermId) return { ok: false, error: "Adopt the idea first." };
  const term = await writableTerm(idea.plannedTermId);
  if (!term.ok) return term;
  if (values.targetEventId) {
    const event = await db.query.events.findFirst({ where: eq(events.id, values.targetEventId), columns: { termId: true } });
    if (event?.termId !== idea.plannedTermId) return { ok: false, error: "Pick an event in the plan's term." };
  }
  await db
    .update(ideas)
    .set({ ...values, updatedByUserId: by(admin), updatedAt: new Date() })
    .where(eq(ideas.key, idea.key));
  return done();
}

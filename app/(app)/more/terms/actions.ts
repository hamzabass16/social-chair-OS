"use server";

import { eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { brothers, handovers, terms } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";

export type TermResult = { ok: true } | { ok: false; error: string };

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a full date.");
const NewTerm = z
  .object({
    label: z.string().trim().min(1, "Give the term a label.").max(40),
    startsOn: Day,
    endsOn: Day,
    chairId: z.string().min(1).max(64).nullable(),
    activate: z.boolean(),
  })
  .refine((term) => term.startsOn < term.endsOn, "The term must end after it starts.");

function refresh() {
  revalidatePath("/", "layout");
}

async function chairExists(chairId: string | null) {
  if (!chairId) return true;
  return Boolean(await db.query.brothers.findFirst({ where: eq(brothers.id, chairId), columns: { id: true } }));
}

/** Only one term is active: the switch is one batch, so there is never zero or two. */
async function activate(termId: string) {
  await db.batch([
    db.update(terms).set({ isActive: false }).where(ne(terms.id, termId)),
    db.update(terms).set({ isActive: true }).where(eq(terms.id, termId)),
  ]);
}

export async function createTerm(input: z.input<typeof NewTerm>): Promise<TermResult> {
  await requireAdmin();
  const parsed = NewTerm.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { label, startsOn, endsOn, chairId, activate: makeActive } = parsed.data;
  if (await db.query.terms.findFirst({ where: eq(terms.label, label) })) return { ok: false, error: `${label} already exists.` };
  if (!(await chairExists(chairId))) return { ok: false, error: "That brother is not on the roster." };
  const [row] = await db.insert(terms).values({ label, startsOn, endsOn, socialChairBrotherId: chairId }).returning({ id: terms.id });
  if (makeActive) await activate(row.id);
  refresh();
  return { ok: true };
}

export async function setActiveTerm(termId: string): Promise<TermResult> {
  await requireAdmin();
  if (!z.string().min(1).max(64).safeParse(termId).success) return { ok: false, error: "No such term." };
  if (!(await db.query.terms.findFirst({ where: eq(terms.id, termId) }))) return { ok: false, error: "No such term." };
  await activate(termId);
  refresh();
  return { ok: true };
}

export async function setTermChair(termId: string, chairId: string | null): Promise<TermResult> {
  await requireAdmin();
  const parsed = z.object({ termId: z.string().min(1).max(64), chairId: z.string().min(1).max(64).nullable() }).safeParse({ termId, chairId });
  if (!parsed.success) return { ok: false, error: "No such term." };
  if (!(await chairExists(parsed.data.chairId))) return { ok: false, error: "That brother is not on the roster." };
  await db.update(terms).set({ socialChairBrotherId: parsed.data.chairId }).where(eq(terms.id, parsed.data.termId));
  // A handover names its chairs from the terms: a corrected chair corrects it.
  if (parsed.data.chairId) {
    await db.update(handovers).set({ incomingBrotherId: parsed.data.chairId }).where(eq(handovers.toTermId, parsed.data.termId));
    await db.update(handovers).set({ outgoingBrotherId: parsed.data.chairId }).where(eq(handovers.fromTermId, parsed.data.termId));
  }
  refresh();
  return { ok: true };
}

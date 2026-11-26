"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { bannedPeople, events } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";

export type BannedResult = { ok: true } | { ok: false; error: string };

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();

const entry = z.object({
  id: z.string().min(1).nullable(),
  name: z.string().trim().min(1, "Name the person.").max(120),
  email: z
    .string()
    .trim()
    .max(200)
    .transform((value) => value.toLowerCase())
    .pipe(z.string().email("That email does not look right.").or(z.literal("")))
    .nullable(),
  reason: z.string().trim().min(1, "Give the reason.").max(500),
  incidentOn: date,
  eventId: z.string().min(1).nullable(),
});

export type BanInput = z.input<typeof entry>;

function done(): BannedResult {
  revalidatePath("/more/banned");
  revalidatePath("/guests");
  return { ok: true };
}

/**
 * Add or edit a ban. Who reported it is never recorded — the row says what
 * happened and when. Which admin entered it is, so the decision is auditable.
 * An event, if given, must exist; its date fills the incident date when none
 * is typed.
 */
export async function saveBan(input: BanInput): Promise<BannedResult> {
  const admin = await requireAdmin();
  const parsed = entry.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, email, ...rest } = parsed.data;

  let incidentOn = rest.incidentOn;
  if (rest.eventId) {
    const event = await db.query.events.findFirst({ where: eq(events.id, rest.eventId), columns: { date: true } });
    if (!event) return { ok: false, error: "That event no longer exists." };
    incidentOn ??= event.date;
  }
  const values = { ...rest, incidentOn, email: email || null };

  if (id) {
    const current = await db.query.bannedPeople.findFirst({ where: eq(bannedPeople.id, id) });
    if (!current) return { ok: false, error: "Not found." };
    await db.update(bannedPeople).set({ ...values, updatedAt: new Date() }).where(eq(bannedPeople.id, id));
  } else {
    await db.insert(bannedPeople).values({ ...values, addedByUserId: admin.id !== "preview" ? admin.id : null });
  }
  return done();
}

/**
 * Lift a ban, with the reason. The row stays — the record that someone was
 * banned, and why it ended, outlives the ban itself. Nothing is ever deleted.
 */
export async function liftBan(id: string, reason: string): Promise<BannedResult> {
  const admin = await requireAdmin();
  const parsed = z
    .object({ id: z.string().min(1), reason: z.string().trim().min(1, "Say why the ban is lifted.").max(300) })
    .safeParse({ id, reason });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const current = await db.query.bannedPeople.findFirst({ where: eq(bannedPeople.id, parsed.data.id) });
  if (!current) return { ok: false, error: "Not found." };
  if (current.removedAt) return { ok: false, error: "That ban was already lifted." };
  await db
    .update(bannedPeople)
    .set({
      removedAt: new Date(),
      removedReason: parsed.data.reason,
      removedByUserId: admin.id !== "preview" ? admin.id : null,
      updatedAt: new Date(),
    })
    .where(eq(bannedPeople.id, parsed.data.id));
  return done();
}

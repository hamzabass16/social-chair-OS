"use server";

import { inArray } from "drizzle-orm";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { brothers, settings } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";

const optionalText = z
  .string()
  .trim()
  .max(120)
  .transform((value) => (value === "" ? null : value))
  .nullable();

/**
 * Blank is not zero.
 *
 * An unrated brother has his competency weight redistributed across what he
 * does have; a brother rated 0 is being told he is the worst in the chapter.
 * The form must be able to say the first thing, so empty stays null.
 */
const competency = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : Number(value)))
  .refine(
    (value) =>
      value === null || (Number.isInteger(value) && value >= 0 && value <= 100),
    "Competency is a whole number 0 to 100, or blank if he is not rated yet.",
  );

const voluntaryHelp = z
  .string()
  .trim()
  .transform((value) => (value === "" ? 0 : Number(value)))
  .refine(
    (value) => Number.isInteger(value) && value >= 0 && value <= 9999,
    "Voluntary help is a count of contributions.",
  );

const brotherInput = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  gradClass: optionalText,
  phone: optionalText,
  email: optionalText.refine(
    (value) => value === null || z.email().safeParse(value).success,
    "Email is not a valid address.",
  ),
  competency,
  voluntaryHelp,
});

export type BrotherInput = z.input<typeof brotherInput>;
export type ActionResult = { ok: true } | { ok: false; error: string };

function refresh() {
  revalidatePath("/more/brothers");
  revalidatePath("/more");
  revalidatePath("/roster");
  revalidatePath("/");
}

export async function createBrother(input: BrotherInput): Promise<ActionResult> {
  await requireAdmin();
  const parsed = brotherInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  await db.insert(brothers).values(parsed.data);
  refresh();
  return { ok: true };
}

export async function updateBrother(
  id: string,
  input: BrotherInput,
): Promise<ActionResult> {
  await requireAdmin();
  const parsed = brotherInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  await db.update(brothers).set(parsed.data).where(eq(brothers.id, id));
  refresh();
  return { ok: true };
}

/**
 * Brothers are never deleted. Assignments and guest attribution point at this
 * row, so removing it would destroy past rosters and the inviter leaderboard.
 * Inactive brothers drop out of assignment pickers and stay in history.
 */
export async function setBrothersActive(
  ids: string[],
  active: boolean,
): Promise<ActionResult> {
  await requireAdmin();
  const parsed = z.array(z.string().min(1)).min(1).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Nothing selected." };

  await db
    .update(brothers)
    .set({ active: z.boolean().parse(active) })
    .where(inArray(brothers.id, parsed.data));
  refresh();
  return { ok: true };
}

/**
 * The weights behind the ordering score.
 *
 * They must add to 100 — not because the arithmetic requires it (the score
 * renormalises anyway) but because a chair reading "50 / 30 / 10 / 5 / 5"
 * should be reading percentages that mean what they say.
 */
const percent = z.number().int().min(0).max(100);

const weightsInput = z
  .object({
    invites: percent,
    competency: percent,
    voluntaryHelp: percent,
    revenue: percent,
    ratio: percent,
  })
  .refine(
    (value) => Object.values(value).reduce((sum, n) => sum + n, 0) === 100,
    "Weights must add to 100.",
  )
  .refine(
    (value) => Object.values(value).some((n) => n > 0),
    "At least one component has to count for something.",
  );

export type WeightsInput = z.input<typeof weightsInput>;

export async function setRosterWeights(
  input: WeightsInput,
): Promise<ActionResult> {
  await requireAdmin();
  const parsed = weightsInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const chapter = await db.query.settings.findFirst({ columns: { id: true } });
  if (!chapter) {
    return { ok: false, error: "Chapter settings are missing. Sign in again." };
  }

  await db
    .update(settings)
    .set({ rosterWeights: parsed.data, updatedAt: new Date() })
    .where(eq(settings.id, chapter.id));

  refresh();
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { setViewedEvent } from "@/app/actions/event";
import { createEventWithTimeline } from "@/lib/events";
import { requireAdmin } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

const eventInput = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  theme: z
    .string()
    .trim()
    .max(120)
    .transform((value) => (value === "" ? null : value))
    .nullable(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
  type: z.enum(["PARTY", "DARTY"]),
  floors: z.enum(["ONE", "TWO"]),
});

export type EventInput = z.input<typeof eventInput>;
export type CreateResult =
  | { ok: true; eventId: string }
  | { ok: false; error: string };

export async function createEvent(input: EventInput): Promise<CreateResult> {
  await requireAdmin();

  const parsed = eventInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const { viewed, readOnly } = await loadTermContext();
  if (!viewed) return { ok: false, error: "No term to create the event in." };
  if (readOnly) {
    return { ok: false, error: "Past terms are read-only. Switch to the active term." };
  }

  const created = await createEventWithTimeline({
    termId: viewed.id,
    ...parsed.data,
  });

  await setViewedEvent(created.id);
  revalidatePath("/", "layout");

  return { ok: true, eventId: created.id };
}

"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { SELECTION_COOKIE_OPTIONS, VIEWED_TERM_COOKIE } from "@/lib/selection-cookies";
import { requireOperator } from "@/lib/session";

/** Which term the operator is looking at. Not a permission — a lens. */
export async function setViewedTerm(termId: string) {
  await requireOperator();
  const id = z.string().min(1).parse(termId);

  const store = await cookies();
  store.set(VIEWED_TERM_COOKIE, id, SELECTION_COOKIE_OPTIONS);

  revalidatePath("/", "layout");
}

export async function readViewedTermId() {
  const store = await cookies();
  return store.get(VIEWED_TERM_COOKIE)?.value ?? null;
}

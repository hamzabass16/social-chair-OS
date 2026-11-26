"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { requireOperator } from "@/lib/session";
import { SELECTION_COOKIE_OPTIONS, VIEWED_EVENT_COOKIE } from "@/lib/selection-cookies";


/** Which event the operator is working on. A lens, like the term selector. */
export async function setViewedEvent(eventId: string) {
  await requireOperator();
  const id = z.string().min(1).parse(eventId);

  const store = await cookies();
  store.set(VIEWED_EVENT_COOKIE, id, SELECTION_COOKIE_OPTIONS);

  revalidatePath("/", "layout");
}

export async function readViewedEventId() {
  const store = await cookies();
  return store.get(VIEWED_EVENT_COOKIE)?.value ?? null;
}

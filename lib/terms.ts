import "server-only";

import { asc, desc, eq } from "drizzle-orm";

import { readViewedTermId } from "@/app/actions/term";
import { db } from "@/lib/db";
import { terms } from "@/lib/db/schema";

/**
 * Everything in the app is scoped to one term. The active term is the default
 * lens; a past term selected in the header is read-only.
 */
export async function loadTermContext() {
  const all = await db.query.terms.findMany({
    orderBy: [desc(terms.startsOn)],
    with: { socialChair: true },
  });

  const options = all.map((term) => ({
    id: term.id,
    label: term.label,
    isActive: term.isActive,
    socialChairName: term.socialChair?.name ?? null,
  }));

  const activeTerm = all.find((term) => term.isActive) ?? all[0] ?? null;
  const requestedId = await readViewedTermId();
  const viewed = all.find((term) => term.id === requestedId) ?? activeTerm;

  return {
    options,
    viewed,
    activeTerm,
    /** Past terms are viewable but never writable. */
    readOnly: viewed ? !viewed.isActive : true,
  };
}

export async function findTermByLabel(label: string) {
  return db.query.terms.findFirst({ where: eq(terms.label, label) });
}

export async function listTermsAscending() {
  return db.query.terms.findMany({ orderBy: [asc(terms.startsOn)] });
}

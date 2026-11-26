/*
 * The handover's draft of a chair's Footprints row. The app drafts; the Manual
 * keeps. The chair pastes it into his row by hand, and next summer the
 * Unfinished Projects he leaves sync back onto the ideas board — the chain
 * continues. Pure, so `npm run check:ideas` covers it.
 */

type DraftIdea = {
  title: string;
  description: string | null;
  status: string;
  doneTermId: string | null;
  plannedTermId: string | null;
};

/** One bullet per idea, in the Manual's own form: "**Title:** description". */
function bullets(ideas: DraftIdea[]) {
  return ideas.map((idea) => `- **${idea.title}:** ${idea.description ?? ""}`.trimEnd()).join("\n");
}

export function footprintDraft(ideas: DraftIdea[], termId: string) {
  const finished = ideas.filter((idea) => idea.status === "DONE" && idea.doneTermId === termId);
  const unfinished = ideas.filter(
    (idea) => (idea.status === "PLANNED" || idea.status === "IN_PROGRESS") && idea.plannedTermId === termId,
  );
  return {
    footprint: bullets(finished),
    unfinished: bullets(unfinished),
    counts: { footprint: finished.length, unfinished: unfinished.length },
  };
}

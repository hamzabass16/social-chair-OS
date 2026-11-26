import { asc, desc, eq, lt } from "drizzle-orm";
import { repeatables } from "@/lib/annual-calendar";
import { loadAnnualCalendar } from "@/lib/calendar-data";
import { Sun } from "lucide-react";

import { AppHeader } from "@/components/app/app-header";
import { BrainstormExport } from "@/components/app/brainstorm-export";
import { PlanEditor } from "@/components/app/plan-editor";
import { SummerTabs } from "@/components/app/summer-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { brothers, terms } from "@/lib/db/schema";
import { loadBrainstormContext, loadPlan } from "@/lib/plan";
import { renderMarkdown } from "@/lib/reference/render";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Plan" };

/**
 * One plan per term: the working document for the year. The active term's by
 * default; `?term=` opens another — last summer's plan, read beside what
 * happened, which is where a returning chair starts. ADMIN edits the active
 * term's; a past term's is read-only.
 */
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const user = await requireOperator();
  const { term: requested } = await searchParams;
  const term =
    (requested ? await db.query.terms.findFirst({ where: eq(terms.id, requested), with: { socialChair: true } }) : null) ??
    (await db.query.terms.findFirst({ where: eq(terms.isActive, true), with: { socialChair: true } }));

  if (!term) {
    return (
      <>
        <AppHeader title="Plan" />
        <PageBody>
          <SummerTabs />
          <EmptyState icon={Sun} title="No active term." instruction="The plan belongs to a term. Start the new term in Settings → Handover." action={null} />
        </PageBody>
      </>
    );
  }

  const previous = await db.query.terms.findFirst({
    where: lt(terms.startsOn, term.startsOn),
    orderBy: [desc(terms.startsOn)],
    columns: { id: true, label: true },
  });
  const [plan, roster, calendar] = await Promise.all([
    loadPlan(term.id, previous?.id ?? null, !term.isActive),
    db.query.brothers.findMany({ where: eq(brothers.active, true), columns: { id: true, name: true }, orderBy: [asc(brothers.name)] }),
    loadAnnualCalendar(),
  ]);
  const editable = user.role === "ADMIN" && term.isActive;
  const brainstorm = editable ? await loadBrainstormContext(term.id, term.label, previous?.id ?? null) : null;

  // Read-only sections render their light markdown through the Reference
  // renderer, which escapes everything but the markdown itself.
  const rendered = editable
    ? {}
    : Object.fromEntries(Object.entries(plan.sections).map(([key, text]) => [key, renderMarkdown(text, "repo").html]));

  return (
    <>
      <AppHeader
        title="Plan"
        subtitle={`${term.label}${term.socialChair ? ` · Br. ${term.socialChair.name}` : ""}${term.isActive ? "" : " · read-only"}`}
      />
      <PageBody>
        <SummerTabs />
        <PlanEditor
          termId={term.id}
          termLabel={term.label}
          chair={term.socialChair?.name ?? null}
          previousLabel={previous?.label ?? null}
          isPast={!term.isActive}
          editable={editable}
          plan={plan}
          rendered={rendered}
          roster={roster}
          repeatables={repeatables(calendar.slots)}
          brainstorm={brainstorm ? <BrainstormExport context={brainstorm} /> : null}
        />
      </PageBody>
    </>
  );
}

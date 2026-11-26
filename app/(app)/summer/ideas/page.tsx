import { readFileSync } from "node:fs";
import path from "node:path";

import { AppHeader } from "@/components/app/app-header";
import { IdeaGenerator } from "@/components/app/idea-generator";
import { IdeasBoard } from "@/components/app/ideas-board";
import { SummerTabs } from "@/components/app/summer-tabs";
import { PageBody } from "@/components/ui/page-body";
import { and, asc, eq, gte } from "drizzle-orm";

import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";
import { loadSyncedDocument } from "@/lib/drive-sync";
import { parseFootprints } from "@/lib/footprints";
import { chainFor, loadIdeas } from "@/lib/ideas";
import { loadGuestDefaults } from "@/lib/beverage-defaults";
import { loadBrainstormContext } from "@/lib/plan";
import { loadSummerContext } from "@/lib/summer";
import { houseDay } from "@/lib/timeline";
import type { IdeaArea } from "@/lib/seed-data/idea-seed";
import { creditedTermLabel, needsMatch, suggestSettlement } from "@/lib/ideas-reconcile";
import { ManualCheck } from "@/components/app/manual-check";
import { requireOperator } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Ideas" };

/**
 * The ideas board: every chair's unfinished projects, and what became of them.
 * The Manual's Footprints table is canonical for the ideas; the app keeps
 * their status, tags, and the terms that planned and finished them.
 */
export default async function IdeasPage() {
  const user = await requireOperator();
  const [{ activeTerm }, ideas, synced, summer, areaRows] = await Promise.all([
    loadTermContext(),
    loadIdeas(),
    loadSyncedDocument("manual"),
    loadSummerContext(),
    db.query.ideaAreas.findMany({ columns: { name: true }, orderBy: (area, { asc: byAsc }) => [byAsc(area.sortOrder), byAsc(area.name)] }),
  ]);
  const [brainstorm, upcoming] = summer
    ? await Promise.all([
        loadBrainstormContext(summer.active.id, summer.active.label, summer.previous?.id ?? null),
        db.query.events.findMany({
          where: and(eq(events.termId, summer.active.id), gte(events.date, houseDay())),
          columns: { id: true, name: true, date: true, type: true, floors: true },
          orderBy: [asc(events.date)],
        }),
      ])
    : [null, []];
  // Each night's forecast beside the usual night, so the generator reads size, not names.
  const usual = upcoming.length ? (await loadGuestDefaults(null)).TWO : null;
  const options = await Promise.all(
    upcoming.map(async (event) => ({
      ...event,
      expectedGuests: (await loadGuestDefaults(event))[event.floors].value,
      typicalGuests: usual?.source === "HISTORY" ? usual.value : null,
    })),
  );
  const manual = synced?.content ?? readFileSync(path.join(process.cwd(), "context", "the-manual.md"), "utf8");
  const footprints = parseFootprints(manual);
  // A chair whose row is missing keeps his place until his removal is recorded in Sync review.
  const chain = await chainFor(footprints, ideas);

  return (
    <>
      <AppHeader title="Ideas" subtitle="The chain of Social Chairs, and what each left unfinished" />
      <PageBody>
        <SummerTabs />
        <IdeasBoard
          canEdit={user.role === "ADMIN"}
          activeTermLabel={activeTerm?.label ?? null}
          problem={footprints.ok ? (synced?.ideasError ?? null) : footprints.reason}
          freshness={<ManualCheck canSync={user.role === "ADMIN"} />}
          areaNames={areaRows.map((area) => area.name)}
          unreadable={footprints.ok ? footprints.chairs.flatMap((chair) => chair.unreadable.map((text) => ({ chair: chair.name, text }))) : []}
          generator={
            <IdeaGenerator
              canEdit={user.role === "ADMIN"}
              events={options}
              brainstorm={brainstorm}
              ideas={ideas
                .filter((idea) => !needsMatch(idea))
                .map(({ key, title, description, kind, areas, status }) => ({ key, title, description, kind, areas, status }))}
            />
          }
          chairs={chain}
          ideas={ideas.map((idea) => ({
            key: idea.key,
            source: idea.source,
            title: idea.title,
            description: idea.description,
            chair: idea.chair,
            chairClass: idea.chairClass,
            reign: idea.reign,
            status: idea.status,
            kind: idea.kind,
            // jsonb: written only through the zod-checked actions, so the list is known.
            areas: idea.areas as IdeaArea[],
            note: idea.note,
            plannedTerm: idea.plannedTerm,
            doneTerm: idea.doneTerm,
            inManual: idea.inManual,
            needsMatch: needsMatch(idea),
            suggested: needsMatch(idea) && footprints.ok ? suggestSettlement(idea.key, footprints.chairs) : null,
            creditTerm: creditedTermLabel(idea.reign),
            tagsSuggested: idea.tagsConfirmedAt === null,
            settled: idea.settledAs && idea.settledAt ? { as: idea.settledAs, by: idea.settledBy, at: idea.settledAt, reason: idea.settledReason } : null,
          }))}
        />
      </PageBody>
    </>
  );
}

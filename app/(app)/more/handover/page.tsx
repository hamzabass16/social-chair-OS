import { readFileSync } from "node:fs";
import { join } from "node:path";

import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { ManualCheck } from "@/components/app/manual-check";
import { FootprintDraft } from "@/components/app/footprint-draft";
import { RunbookSections } from "@/components/app/runbook-sections";
import { HandoverHistory, HandoverScreen } from "@/components/app/handover-screen";
import { ListLinkRow, ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { footprintDraft } from "@/lib/footprint-draft";
import { ensureCurrentHandover, loadHandoverDetail, loadHandoverHistory, VERCEL_RUNBOOK } from "@/lib/handover";
import { runbookLink, splitRunbook } from "@/lib/runbook";
import { requireOperator } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Handover" };

export default async function HandoverPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");

  const transition = await ensureCurrentHandover();
  const { activeTerm } = await loadTermContext();
  const [current, history, ideas] = await Promise.all([
    transition.kind === "handover" ? loadHandoverDetail(transition.id) : null,
    loadHandoverHistory(),
    db.query.ideas.findMany({
      columns: { title: true, description: true, status: true, doneTermId: true, plannedTermId: true, mergedIntoKey: true },
    }),
  ]);
  // The Footprints row is the outgoing chair's: drafted from their term's ideas.
  const outgoingTermId = current?.fromTermId ?? activeTerm?.id;
  const draft = outgoingTermId ? footprintDraft(ideas.filter((idea) => !idea.mergedIntoKey), outgoingTermId) : null;

  /*
   * Runbooks, read from the repository files so the app and the repo show one
   * text. A step whose link is docs/<file>.md#<section> shows that section; the
   * Vercel account's step shows the move itself, Parts A to C and what to do if
   * it goes wrong.
   */
  let runbooks: Record<string, React.ReactNode> | undefined;
  if (current) {
    const chairs = { outgoing: current.from.chair, incoming: current.to.chair };
    const read = (file: string) => splitRunbook(readFileSync(join(process.cwd(), file), "utf8"));
    runbooks = {};
    for (const item of current.items) {
      if (!item.templateKey) continue;
      if (item.templateKey === "vercel") {
        const { intro, sections } = read(VERCEL_RUNBOOK);
        const move = sections.filter((section) => (section.part ? ["A", "B", "C"].includes(section.part) : section.anchor.startsWith("if-")));
        runbooks.vercel = <RunbookSections intro={intro} sections={move} chairs={chairs} underCheckbox />;
        continue;
      }
      const link = runbookLink(item.href);
      if (!link) continue;
      const { intro, sections } = read(link.file);
      runbooks[item.templateKey] = link.anchor ? (
        <RunbookSections sections={sections.filter((section) => section.anchor === link.anchor)} chairs={chairs} underCheckbox />
      ) : (
        <RunbookSections intro={intro} sections={sections} chairs={chairs} underCheckbox />
      );
    }
  }

  return (
    <>
      <AppHeader
        title="Handover"
        subtitle={current ? `${current.from.term} → ${current.to.term}` : "From one Social Chair to the next"}
      />
      <PageBody>
        <ManualCheck canSync={user.role === "ADMIN"} />
        {current ? (
          <HandoverScreen detail={current} extras={draft ? { footprint: <FootprintDraft {...draft} /> } : undefined} runbooks={runbooks} />
        ) : transition.kind === "returning" ? (
          <ListSection
            header="No handover this year"
            footer="A chair who continues hands nothing over. The yearly upkeep — prices, The Greens, the equipment, the dependency update — is on the summer checklist."
          >
            <p className="px-4 py-3 text-body">
              Br. {transition.chair} continues as Social Chair into {transition.termLabel}.
            </p>
            <ListLinkRow href="/summer" label="Summer checklist" />
          </ListSection>
        ) : transition.kind === "none" ? (
          <ListSection header="No handover open">
            <p className="px-4 py-3 text-body">{transition.reason}</p>
            <ListLinkRow href="/more/terms" label="Terms" />
          </ListSection>
        ) : null}

        <HandoverHistory history={history} openId={current?.id ?? null} />
      </PageBody>
    </>
  );
}

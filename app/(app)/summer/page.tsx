import { asc, eq } from "drizzle-orm";
import { Sun } from "lucide-react";

import { AppHeader } from "@/components/app/app-header";
import { SummerChecklist } from "@/components/app/summer-checklist";
import { SummerTabs } from "@/components/app/summer-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { brothers } from "@/lib/db/schema";
import { driveUrl, findDoc } from "@/lib/reference/documents";
import type { SummerLink } from "@/lib/seed-data/summer-items";
import { requireOperator } from "@/lib/session";
import { loadChecklist, loadSummerContext } from "@/lib/summer";

export const metadata = { title: "Summer" };

/**
 * The summer checklist for the term being planned — the active term. A new
 * chair starts with the Manual and the handover; a returning chair starts by
 * setting last summer's plan beside what happened.
 */
export default async function SummerPage() {
  const user = await requireOperator();
  const context = await loadSummerContext();

  if (!context) {
    return (
      <>
        <AppHeader title="Summer" />
        <PageBody>
          <SummerTabs />
          <EmptyState
            icon={Sun}
            title="No active term."
            instruction="Summertime Planning prepares the active term. Start the new term in Settings → Handover."
            action={null}
          />
        </PageBody>
      </>
    );
  }

  const { active, previous, returning } = context;
  const [checklist, roster] = await Promise.all([
    loadChecklist(active.id, returning),
    db.query.brothers.findMany({
      where: eq(brothers.active, true),
      columns: { id: true, name: true },
      orderBy: [asc(brothers.name)],
    }),
  ]);

  const manualUrl = driveUrl(findDoc("manual")!.driveFileId);
  const resolve = (link: SummerLink | undefined) => {
    if (!link) return null;
    if (link.kind === "app") return { href: link.href, label: link.label, external: false };
    if (link.kind === "manual-doc") return { href: manualUrl, label: link.label, external: true };
    if (!previous) return null;
    return link.to === "analytics"
      ? { href: `/analytics?term=${previous.id}`, label: `${link.label} (${previous.label})`, external: false }
      : { href: `/summer/plan?term=${previous.id}`, label: `${link.label} (${previous.label})`, external: false };
  };

  const chair = active.socialChair?.name ?? null;
  return (
    <>
      <AppHeader
        title="Summer"
        subtitle={`${active.label}${chair ? ` · Br. ${chair}` : ""} · ${returning ? "returning" : "first year"}`}
      />
      <PageBody>
        <SummerTabs />
        <SummerChecklist
          termId={active.id}
          canEdit={user.role === "ADMIN"}
          done={checklist.done}
          total={checklist.total}
          roster={roster}
          items={checklist.items.map((item) => ({
            key: item.key,
            title: item.title,
            detail: item.detail ?? null,
            meeting: item.meeting ?? null,
            link: resolve(item.link),
            done: item.done,
            doneAt: item.doneAt,
            doneBy: item.doneBy,
            ownerId: item.ownerId,
            ownerName: item.ownerName,
            notes: item.notes,
          }))}
        />
      </PageBody>
    </>
  );
}

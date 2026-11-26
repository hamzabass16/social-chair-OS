import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { ManualCheck } from "@/components/app/manual-check";
import { SyncReview } from "@/components/app/sync-review";
import { PageBody } from "@/components/ui/page-body";
import { countPendingGreens, greensToPaste } from "@/lib/greens";
import { requireOperator } from "@/lib/session";
import { loadSyncReview, pasteFor } from "@/lib/sync";
import { findDataset } from "@/lib/sync-datasets";
import { houseTime } from "@/lib/timeline";

export const metadata = { title: "Sync review" };

/** Every difference between the documents and the app, each one step from resolved. */
export default async function SyncReviewPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  const [review, pending, toPaste] = await Promise.all([loadSyncReview(), countPendingGreens(), greensToPaste()]);
  const open = review.differences + review.changes.length + review.edits.length + pending + toPaste.length;
  return (
    <>
      <AppHeader
        title="Sync review"
        subtitle={open === 0 ? "The app and the documents agree." : `${open} ${open === 1 ? "thing" : "things"} to resolve between the app and the documents`}
      />
      <PageBody>
        <ManualCheck canSync={user.role === "ADMIN"} />
        <SyncReview
          changeLogFound={review.changeLogFound}
          chain={review.chain}
          edits={review.edits.map(({ key, where, text, differs }) => ({ key, where, text, differs }))}
          greens={{ pending, toPaste: toPaste.map((row) => row.name) }}
          changes={review.changes.map((change) => ({ id: change.id, code: change.code, summary: change.summary, reason: change.reason, line: change.line, where: change.where, paste: change.paste, why: change.why }))}
          resolved={review.resolved.map((change) => ({
            id: change.id,
            code: change.code,
            summary: change.summary,
            reason: change.resolvedReason ?? "",
            resolvedBy: change.resolvedBy ?? "someone",
            resolvedAt: change.resolvedAt ? houseTime(change.resolvedAt, "d MMM yyyy, h:mm a") : "",
          }))}
          sections={review.sections.map((section) => ({
            key: section.key,
            label: section.label,
            changedOn: section.changedAt ? houseTime(section.changedAt, "d MMMM yyyy") : null,
            editors: section.editors,
          }))}
          datasets={review.datasets.map((dataset) => {
            const def = findDataset(dataset.key)!;
            return {
              ...dataset,
              columns: def.columns.map(({ field, label }) => ({ field, label })),
              differences: dataset.differences.map((d) => {
                const item = "doc" in d && d.doc ? d.doc : "app" in d && d.app ? d.app : "to" in d ? d.to : "base" in d && d.base ? d.base : null;
                return { ...d, paste: pasteFor(def, d), name: item ? def.describe(item) : d.key };
              }),
            };
          })}
        />
      </PageBody>
    </>
  );
}

import { notFound, redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { ApplyUpcoming, StandardEditor } from "@/components/app/standard-editor";
import { PageBody } from "@/components/ui/page-body";
import { planFingerprint, planPostsUpcoming, planTariffUpcoming } from "@/lib/apply-upcoming-data";
import { requireOperator } from "@/lib/session";
import { findOwned } from "@/lib/owned-standards";
import { sectionWhere, syncDataset } from "@/lib/sync";
import { formatHeadcount } from "@/lib/headcount";
import { findDataset } from "@/lib/sync-datasets";

export const metadata = { title: "Standard" };

export default async function StandardPage({ params }: { params: Promise<{ dataset: string }> }) {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  const { dataset: key } = await params;
  // An app-owned standard: the working copy is here, the Manual is the record.
  const owned = findOwned(key);
  if (owned) {
    const rows = await owned.readApp();
    return (
      <>
        <AppHeader title={owned.label} subtitle={`The app holds the working copy · recorded in ${sectionWhere(owned.sectionOf(rows[0]?.fields ?? {}))}`} />
        <PageBody>
          <StandardEditor
            owned
            dataset={owned.key}
            label={owned.label}
            columns={owned.columns}
            fixedSet={owned.fixedSet ?? false}
            unreadable={null}
            rows={rows.map((row) => ({ key: row.key, name: owned.describe(row.fields), fields: row.fields }))}
          />
        </PageBody>
      </>
    );
  }
  const dataset = findDataset(key);
  if (!dataset) notFound();
  const review = await syncDataset(dataset);
  const rows = await dataset.readApp();

  const posts = key === "job-posts" ? await planPostsUpcoming() : null;
  const tariff = key === "tariff" ? await planTariffUpcoming() : null;
  const plan =
    posts
      ? posts.map(({ event, ops, named }) => ({
          event,
          named,
          lines: ops.map((op) =>
            op.op === "add" ? `Add ${op.post.name}` : op.op === "remove" ? `Remove ${op.name}` : `Change ${op.name}: ${formatHeadcount({ min: op.to.brothersRequired, max: op.to.brothersMax, note: op.to.brothersNote })} ${op.to.brothersMax === 1 ? "brother" : "brothers"}, ${op.to.area}`,
          ),
        }))
      : tariff
        ? tariff.map(({ event, ops, guests }) => ({ event, named: [], guests, lines: ops.map((op) => `${op.label}: ${op.from === null ? "none" : `$${op.from}`} → $${op.to}`) }))
        : null;

  return (
    <>
      <AppHeader title={dataset.label} subtitle={dataset.where} />
      <PageBody>
        <StandardEditor
          dataset={dataset.key}
          label={dataset.label}
          columns={dataset.columns}
          fixedSet={dataset.key === "beverage"}
          unreadable={review.status === "unreadable" ? review.reason : null}
          rows={rows.map((row) => ({ key: row.key, name: dataset.describe(row), fields: row.fields }))}
        />
        {plan && (key === "job-posts" || key === "tariff") ? <ApplyUpcoming dataset={key} plan={plan} fingerprint={planFingerprint(posts ?? tariff ?? [])} /> : null}
      </PageBody>
    </>
  );
}

import { redirect } from "next/navigation";
import type { Route } from "next";

import { AppHeader } from "@/components/app/app-header";
import { ListLinkRow, ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { requireOperator } from "@/lib/session";
import { OWNED } from "@/lib/owned-standards";
import { DATASETS } from "@/lib/sync-datasets";

export const metadata = { title: "Standards" };

/** The standards the app applies and new events copy, each kept in sync with its document. */
export default async function StandardsPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  return (
    <>
      <AppHeader title="Standards" subtitle="What new events copy and the app applies" />
      <PageBody>
        <ListSection header="Kept in sync with a document" footer="Edit here or in the document; Sync review catches every difference.">
          {DATASETS.map((dataset) => (
            <ListLinkRow key={dataset.key} href={`/more/standards/${dataset.key}` as Route} label={dataset.label} detail={dataset.where} />
          ))}
        </ListSection>
        <ListSection header="Worked here, recorded in the Manual" footer="The app holds the working copy. Every change asks for a reason and gives you the sentence and the Change Log line to add to the Manual.">
          {OWNED.map((dataset) => (
            <ListLinkRow key={dataset.key} href={`/more/standards/${dataset.key}` as Route} label={dataset.label} />
          ))}
        </ListSection>
      </PageBody>
    </>
  );
}

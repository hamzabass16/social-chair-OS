import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { GreensScreen } from "@/components/app/greens-screen";
import { PageBody } from "@/components/ui/page-body";
import { loadGreensReview } from "@/lib/greens";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "The Greens" };

/** ADMIN only: the review shows names that are not yet cleared to be seen. */
export default async function GreensPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  const rows = await loadGreensReview();
  return (
    <>
      <AppHeader title="The Greens" subtitle="The AP password pool. Synced from Drive; nothing is drawn until approved." />
      <PageBody>
        <GreensScreen rows={rows.map((row) => ({ id: row.id, name: row.name, status: row.status, firstSeen: row.firstSeenAt.toISOString() }))} />
      </PageBody>
    </>
  );
}

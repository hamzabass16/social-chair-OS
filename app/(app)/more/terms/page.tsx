import { asc, desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { TermsScreen } from "@/components/app/terms-screen";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { brothers, terms } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";
import { nextTermDefaults } from "@/lib/term-rules";
import { houseDay } from "@/lib/timeline";

export const metadata = { title: "Terms" };

export default async function TermsPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  const [all, roster] = await Promise.all([
    db.query.terms.findMany({ orderBy: [desc(terms.startsOn)], with: { socialChair: true } }),
    db.query.brothers.findMany({ where: eq(brothers.active, true), columns: { id: true, name: true }, orderBy: [asc(brothers.name)] }),
  ]);
  const latest = all[0];
  // With no term at all, the academic year that contains today.
  const today = houseDay();
  const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 9 ? 1 : 0);
  const defaults = latest
    ? { ...nextTermDefaults(latest), chairId: latest.socialChairBrotherId }
    : { label: `${year}-${String((year + 1) % 100).padStart(2, "0")}`, startsOn: `${year}-09-01`, endsOn: `${year + 1}-08-31`, chairId: null };

  return (
    <>
      <AppHeader title="Terms" subtitle="One academic year each, and who chairs it" />
      <PageBody>
        <TermsScreen
          brothers={roster}
          defaults={defaults}
          rows={all.map((term) => ({
            id: term.id,
            label: term.label,
            startsOn: term.startsOn,
            endsOn: term.endsOn,
            isActive: term.isActive,
            chairId: term.socialChairBrotherId,
            chairName: term.socialChair?.name ?? null,
          }))}
        />
      </PageBody>
    </>
  );
}

import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { AccountsScreen } from "@/components/app/accounts-screen";
import { AppHeader } from "@/components/app/app-header";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { brothers, externalAccounts } from "@/lib/db/schema";
import { ensureAccountsSeeded } from "@/lib/handover";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  await ensureAccountsSeeded();
  const [accounts, roster] = await Promise.all([
    db.query.externalAccounts.findMany({ orderBy: [asc(externalAccounts.sortOrder)], with: { owner: true } }),
    db.query.brothers.findMany({ where: eq(brothers.active, true), columns: { id: true, name: true }, orderBy: [asc(brothers.name)] }),
  ]);
  return (
    <>
      <AppHeader title="Accounts" subtitle="What the app and the role run on, and who holds each now" />
      <PageBody>
        <AccountsScreen
          brothers={roster}
          rows={accounts.map((account) => ({
            id: account.id,
            name: account.name,
            purpose: account.purpose,
            kind: account.kind,
            url: account.url,
            notes: account.notes,
            ownerBrotherId: account.ownerBrotherId,
            ownerName: account.owner?.name ?? null,
            retired: account.retiredAt !== null,
          }))}
        />
      </PageBody>
    </>
  );
}

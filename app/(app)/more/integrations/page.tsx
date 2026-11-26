import { readFileSync } from "node:fs";
import { join } from "node:path";

import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { IntegrationsScreen } from "@/components/app/integrations-screen";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { brothers, integrations } from "@/lib/db/schema";
import { sectionOf } from "@/lib/manual-sections";
import { renderMarkdown } from "@/lib/reference/render";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  const guide = readFileSync(join(process.cwd(), "context", "ticketing-integration.md"), "utf8");
  const [row, roster] = await Promise.all([
    db.query.integrations.findFirst({ where: eq(integrations.key, "ticketing"), with: { owner: true } }),
    db.query.brothers.findMany({ where: eq(brothers.active, true), columns: { id: true, name: true }, orderBy: [asc(brothers.name)] }),
  ]);
  // The prompt carries the contract and the door data, verbatim: the two
  // sections the other side builds against.
  const contract = [`## The contract\n${sectionOf(guide, { from: /^the contract$/i }) ?? ""}`, `## Door data\n${sectionOf(guide, { from: /^door data$/i }) ?? ""}`].join("\n\n");

  return (
    <>
      <AppHeader title="Integrations" subtitle="Outside systems, who runs them, and how they connect" />
      <PageBody>
        <IntegrationsScreen
          brothers={roster}
          appUrl={process.env.NEXTAUTH_URL ?? "the app's address"}
          contract={contract}
          guideHtml={renderMarkdown(guide, "repo").html}
          initial={{
            systemName: row?.systemName ?? "",
            url: row?.url ?? "",
            ownerBrotherId: row?.ownerBrotherId ?? null,
            ownerName: row?.ownerName ?? "",
            ownerContact: row?.ownerContact ?? "",
            notes: row?.notes ?? "",
            ownerLabel: row?.owner?.name ?? null,
          }}
        />
      </PageBody>
    </>
  );
}

import { asc } from "drizzle-orm";
import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { AccessRequestsPanel } from "@/components/app/access-requests-panel";
import { AccessScreen } from "@/components/app/access-screen";
import { PageBody } from "@/components/ui/page-body";
import { loadAccessRequests } from "@/lib/access-requests";
import { db } from "@/lib/db";
import { allowedEmails } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";
import { houseTime } from "@/lib/timeline";

export const metadata = { title: "Access" };

export default async function AccessPage() {
  const user = await requireOperator();
  // A VIEWER does not see this screen at all. Not read-only — absent.
  if (user.role !== "ADMIN") redirect("/more");

  const [allowed, operators, requests] = await Promise.all([
    db.query.allowedEmails.findMany({ orderBy: [asc(allowedEmails.invitedAt)] }),
    db.query.users.findMany(),
    loadAccessRequests(),
  ]);

  const byEmail = new Map(
    operators.map((operator) => [operator.email.toLowerCase(), operator]),
  );
  const invitedBy = new Map(operators.map((operator) => [operator.id, operator]));

  const rows = allowed.map((row) => {
    const operator = byEmail.get(row.email.toLowerCase());
    return {
      id: row.id,
      email: row.email,
      role: row.role,
      // Active means they have signed in at least once and are not deactivated.
      status: operator && operator.active ? ("ACTIVE" as const) : ("PENDING" as const),
      invitedByEmail: row.invitedBy
        ? (invitedBy.get(row.invitedBy)?.email ?? null)
        : null,
      invitedAt: row.invitedAt.toISOString(),
      isSelf: row.email.toLowerCase() === (user.email ?? "").toLowerCase(),
    };
  });

  const activeAdmins = rows.filter(
    (row) => row.role === "ADMIN" && row.status === "ACTIVE",
  );

  return (
    <>
      <AppHeader
        title="Access"
        subtitle="Who can sign in. Adding an email is the invitation — no email is sent."
      />
      <PageBody>
        <AccessScreen
          rows={rows}
          activeAdminEmails={activeAdmins.map((row) => row.email)}
        />
        <div className="mt-6 space-y-6">
          <AccessRequestsPanel
            rows={requests.map((request) => ({
              id: request.id,
              email: request.email,
              name: request.name,
              pictureUrl: request.pictureUrl,
              note: request.note,
              status: request.status,
              requestedAt: houseTime(request.requestedAt, "d MMM"),
              decidedBy:
                request.decidedBy?.name ?? request.decidedBy?.email ?? null,
              decisionNote: request.decisionNote,
            }))}
          />
        </div>
      </PageBody>
    </>
  );
}

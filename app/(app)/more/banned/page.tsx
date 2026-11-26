import { desc } from "drizzle-orm";

import { AppHeader } from "@/components/app/app-header";
import { BannedScreen } from "@/components/app/banned-screen";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { bannedPeople } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Banned list" };

/**
 * The banned list, canonical in the app. Triage flags matches at every event,
 * and the ticketing scanner asks `/api/banned/check`. ADMIN edits; lifted bans
 * stay as a record.
 */
export default async function BannedPage() {
  const user = await requireOperator();
  const { activeTerm } = await loadTermContext();
  const [rows, allEvents, operators] = await Promise.all([
    db.query.bannedPeople.findMany({
      orderBy: [desc(bannedPeople.addedAt)],
      with: { event: { columns: { name: true } } },
    }),
    db.query.events.findMany({
      columns: { id: true, name: true, date: true, termId: true },
      orderBy: (events, { desc: d }) => [d(events.date)],
    }),
    db.query.users.findMany({ columns: { id: true, name: true, email: true } }),
  ]);
  // Operators, not witnesses: who decided, for the audit trail.
  const who = (id: string | null) => {
    const operator = operators.find((candidate) => candidate.id === id);
    return operator ? (operator.name ?? operator.email) : null;
  };

  return (
    <>
      <AppHeader title="Banned list" subtitle={`${rows.filter((row) => !row.removedAt).length} banned`} />
      <PageBody>
        <BannedScreen
          canEdit={user.role === "ADMIN"}
          rows={rows.map((row) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            reason: row.reason,
            incidentOn: row.incidentOn,
            eventId: row.eventId,
            eventName: row.event?.name ?? null,
            addedAt: row.addedAt.toISOString(),
            removedAt: row.removedAt?.toISOString() ?? null,
            removedReason: row.removedReason,
            addedBy: who(row.addedByUserId),
            removedBy: who(row.removedByUserId),
          }))}
          // This term's events first: the incident is almost always recent.
          events={[
            ...allEvents.filter((event) => event.termId === activeTerm?.id),
            ...allEvents.filter((event) => event.termId !== activeTerm?.id),
          ].map(({ id, name, date }) => ({ id, name, date }))}
        />
      </PageBody>
    </>
  );
}

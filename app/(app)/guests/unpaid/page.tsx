import { format, parseISO } from "date-fns";
import { ArrowLeft, Wallet } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { UnpaidList } from "@/components/app/unpaid-list";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { asc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { brothers } from "@/lib/db/schema";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";
import { loadUnpaid } from "@/lib/triage";
import { houseTime } from "@/lib/timeline";

export const metadata = { title: "Unpaid" };

/**
 * The people who submitted and never sent money.
 *
 * Its own page rather than a section of the queue, because it is a different
 * job: the queue is judgement and this is collection. Mixing them is what made
 * the queue look infinite — at the first event measured, 82% of the apparent
 * backlog was this list.
 */
export default async function UnpaidPage() {
  const user = await requireOperator();
  const { viewedEvent, readOnly } = await loadEventContext();
  if (!viewedEvent) redirect("/guests");

  const [unpaid, roster] = await Promise.all([
    loadUnpaid(viewedEvent.id, viewedEvent.termId),
    db.query.brothers.findMany({
      where: eq(brothers.active, true),
      orderBy: [asc(brothers.name)],
      columns: { id: true, name: true },
    }),
  ]);

  return (
    <>
      <AppHeader
        title="Unpaid"
        subtitle={`${viewedEvent.name} · ${format(parseISO(viewedEvent.date), "EEE d MMM")}`}
        action={
          <Button size="sm" variant="secondary" asChild>
            <Link href="/guests">
              <ArrowLeft className="size-4" aria-hidden />
              Queue
            </Link>
          </Button>
        }
      />
      <PageBody>
        {unpaid.submissions === 0 ? (
          <ListSection>
            <EmptyState
              icon={Wallet}
              title="Everyone has paid"
              instruction="No clean submission is waiting on money. Anything still pending needs a decision, not a reminder."
              action={
                <Button variant="secondary" asChild>
                  <Link href="/guests">Back to the queue</Link>
                </Button>
              }
            />
          </ListSection>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-3 gap-px overflow-hidden rounded-card bg-hairline">
              <div className="bg-surface px-4 py-3">
                <p className="section-header">Owed</p>
                <p className="data mt-1 text-title-2 text-warn">
                  ${Math.round(unpaid.owed).toLocaleString()}
                </p>
              </div>
              <div className="bg-surface px-4 py-3">
                <p className="section-header">Guests</p>
                <p className="data mt-1 text-title-2">{unpaid.guests}</p>
              </div>
              <div className="bg-surface px-4 py-3">
                <p className="section-header">Submissions</p>
                <p className="data mt-1 text-title-2">{unpaid.submissions}</p>
              </div>
            </div>

            <p className="mb-5 text-subhead text-text-secondary">
              Each of these approves itself the moment payment is confirmed. The
              gap between submitted and confirmed is the largest recoverable
              number here — at the Tuesday checkpoint, hand every brother their
              own list.
            </p>

            <UnpaidList
              eventName={viewedEvent.name}
              roster={roster}
              canAssign={user.role === "ADMIN" && !readOnly}
              groups={unpaid.groups.map((group) => ({
                inviter: group.inviter,
                inviterKey: group.inviterKey,
                unowned: group.unowned,
                ownerName: group.ownerName,
                submissions: group.submissions,
                guests: group.guests,
                owed: group.owed,
                rows: group.rows.map((row) => ({
                  id: row.id,
                  name: row.name,
                  email: row.email,
                  guys: row.guys,
                  girls: row.girls,
                  owed: row.owed,
                  submittedLabel: row.submittedAt
                    ? houseTime(row.submittedAt, "d MMM")
                    : null,
                })),
              }))}
            />
          </>
        )}
      </PageBody>
    </>
  );
}

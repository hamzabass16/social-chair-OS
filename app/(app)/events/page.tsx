import { format, parseISO } from "date-fns";
import { eq } from "drizzle-orm";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";

import { AppHeader } from "@/components/app/app-header";
import { EventsScreen } from "@/components/app/events-screen";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { eventJobPosts, eventPricingRules, shifts, tasks } from "@/lib/db/schema";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Events" };

export default async function EventsPage() {
  const user = await requireOperator();
  const { term, events, readOnly } = await loadEventContext();
  const canCreate = user.role === "ADMIN" && !readOnly;

  // What a delete would take with it, named in the confirmation.
  const counts = await Promise.all(
    events.map(async (event) => ({
      id: event.id,
      tasks: await db.$count(tasks, eq(tasks.eventId, event.id)),
      shifts: await db.$count(shifts, eq(shifts.eventId, event.id)),
      jobPosts: await db.$count(eventJobPosts, eq(eventJobPosts.eventId, event.id)),
      pricingRules: await db.$count(
        eventPricingRules,
        eq(eventPricingRules.eventId, event.id),
      ),
    })),
  );
  const countsById = new Map(counts.map((row) => [row.id, row]));

  const rows = events.map((event) => {
    const metrics = event.metrics;
    const girls = metrics?.girls ?? null;
    const guys = metrics?.guys ?? null;
    return {
      id: event.id,
      name: event.name,
      theme: event.theme,
      date: event.date,
      dateLabel: format(parseISO(event.date), "EEE d MMM yyyy"),
      type: event.type,
      floors: event.floors,
      status: event.status,
      invites: metrics?.totalInvites ?? null,
      approved: metrics?.approvedGuests ?? null,
      revenue: metrics?.approvedRevenue ?? null,
      ratio: girls !== null && guys ? girls / guys : null,
      // A flag that only appears on the detail page is a flag most readers
      // never see: this table is where the figures get compared.
      unreliable: (metrics?.dataQualityAffects ?? []) as string[],
      qualityNote: metrics?.dataQualityNote ?? null,
      counts: {
        tasks: countsById.get(event.id)?.tasks ?? 0,
        shifts: countsById.get(event.id)?.shifts ?? 0,
        jobPosts: countsById.get(event.id)?.jobPosts ?? 0,
        pricingRules: countsById.get(event.id)?.pricingRules ?? 0,
      },
    };
  });

  return (
    <>
      <AppHeader
        title="Events"
        subtitle={term.viewed ? (readOnly ? `${term.viewed.label} · read-only` : term.viewed.label) : undefined}
        action={
          canCreate ? (
            <Button size="sm" variant="secondary" asChild>
              <Link href="/events/new">Create event</Link>
            </Button>
          ) : null
        }
      />
      <PageBody>
        {rows.length === 0 ? (
          <EmptyState
            icon={CalendarPlus}
            title={
              readOnly
                ? `No events recorded for ${term.viewed?.label ?? "this term"}.`
                : `No events in ${term.viewed?.label ?? "this term"} yet.`
            }
            instruction={
              readOnly
                ? "Past terms are read-only."
                : "Creating an event generates its timeline and snapshots the job posts and pricing onto it."
            }
            action={
              canCreate ? (
                <Button asChild>
                  <Link href="/events/new">Create event</Link>
                </Button>
              ) : null
            }
          />
        ) : (
          <EventsScreen rows={rows} readOnly={readOnly} canEdit={canCreate} />
        )}
      </PageBody>
    </>
  );
}

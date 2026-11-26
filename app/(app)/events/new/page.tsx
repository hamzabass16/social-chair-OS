import { redirect } from "next/navigation";
import { z } from "zod";

import { AppHeader } from "@/components/app/app-header";
import { PageBody } from "@/components/ui/page-body";
import { loadAnnualCalendar } from "@/lib/calendar-data";
import { db } from "@/lib/db";
import { loadTermContext } from "@/lib/terms";
import { requireAdmin } from "@/lib/session";

import { CreateEventWizard } from "./create-event-wizard";

export const metadata = { title: "Create event" };

/**
 * Pre-filled from the calendar: a ghost or a plan slot's "Create event" sends
 * its name, theme, date and floors. Anything that does not parse is dropped,
 * and the wizard starts blank for that field.
 */
const Prefill = z.object({
  name: z.string().trim().max(80).optional().catch(undefined),
  theme: z.string().trim().max(120).optional().catch(undefined),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  floors: z.enum(["ONE", "TWO"]).optional().catch(undefined),
  type: z.enum(["PARTY", "DARTY"]).optional().catch(undefined),
});

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const prefill = Prefill.parse(
    Object.fromEntries(Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])),
  );
  const { viewed, readOnly } = await loadTermContext();
  if (!viewed || readOnly) redirect("/events");

  // Every past event, so step 3 can rank by proximity to the chosen date
  // rather than looking for an exact slot match that is usually empty.
  const [past, calendar] = await Promise.all([
    db.query.events.findMany({ with: { metrics: true } }),
    loadAnnualCalendar(),
  ]);

  return (
    <>
      <AppHeader title="Create event" subtitle={viewed.label} />
      <PageBody>
        <CreateEventWizard
          termLabel={viewed.label}
          termId={viewed.id}
          prefill={prefill}
          calendar={calendar.slots}
          pastEvents={past.map((event) => ({
            id: event.id,
            termId: event.termId,
            name: event.name,
            date: event.date,
            floors: event.floors,
            invites: event.metrics?.totalInvites ?? null,
            approved: event.metrics?.approvedGuests ?? null,
            revenue: event.metrics?.approvedRevenue ?? null,
            girls: event.metrics?.girls ?? null,
            guys: event.metrics?.guys ?? null,
          }))}
        />
      </PageBody>
    </>
  );
}

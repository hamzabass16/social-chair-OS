import { and, asc, eq, gte } from "drizzle-orm";

import { AppHeader } from "@/components/app/app-header";
import { BeverageCalculator } from "@/components/app/beverage-calculator";
import { PageBody } from "@/components/ui/page-body";
import { batchesFor, SERVINGS_PER_GUEST_DEFAULT } from "@/lib/beverage";
import { loadGuestDefaults, walkInDefault } from "@/lib/beverage-defaults";
import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";
import { loadBeverageFacts } from "@/lib/sync";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";
import { loadBeverageStock } from "@/lib/stock-data";
import { houseDay } from "@/lib/timeline";

export const metadata = { title: "Beverage" };

/**
 * A tool, not the analysis. The analysis lives in Reference; this page says
 * what to buy, sizes the event, and gives the recipe. It works with no event
 * selected — the guest default then comes from past events, and says so.
 *
 * `?event=` pre-scopes it: the T−14 and T−2 timeline tasks link here.
 */
export default async function BeveragePage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  await requireOperator();
  const { event: preferred } = await searchParams;
  const { viewedEvent, term } = await loadEventContext(preferred);

  const [guestDefaults, stock, upcoming, beverage] = await Promise.all([
    loadGuestDefaults(
      viewedEvent ? { id: viewedEvent.id, date: viewedEvent.date, floors: viewedEvent.floors, type: viewedEvent.type } : null,
    ),
    loadBeverageStock(),
    term.activeTerm
      ? db.query.events.findMany({
          where: and(eq(events.termId, term.activeTerm.id), gte(events.date, houseDay())),
          columns: { id: true, name: true, date: true, floors: true, type: true },
          orderBy: [asc(events.date)],
          limit: 2,
        })
      : Promise.resolve([]),
    loadBeverageFacts(),
  ]);


  // The same default the calculator would show for each event, at the house
  // servings rate: what the next two events will need if nothing changes.
  const nextTwo = await Promise.all(
    upcoming.map(async (event) => {
      const guests = (await loadGuestDefaults(event))[event.floors];
      return {
        name: event.name,
        date: event.date,
        batches: batchesFor(guests.value, 0, SERVINGS_PER_GUEST_DEFAULT),
        source: guests.label,
      };
    }),
  );

  return (
    <>
      <AppHeader title="Beverage" subtitle={viewedEvent?.name} />
      <PageBody>
        <BeverageCalculator
          eventName={viewedEvent?.name ?? null}
          eventFloors={viewedEvent?.floors ?? null}
          guestDefaults={guestDefaults}
          walkIns={walkInDefault()}
          stock={stock}
          nextTwo={nextTwo}
          facts={beverage.facts}
        />
      </PageBody>
    </>
  );
}

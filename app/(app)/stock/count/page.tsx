import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { StockCount } from "@/components/app/stock-count";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { events } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/session";
import { loadStock, stockEvents } from "@/lib/stock-data";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Count stock" };

/** The count form. `?event=` pre-scopes it — the after-event task links here. */
export default async function StockCountPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  await requireAdmin();
  const [{ event: requested }, { activeTerm }] = await Promise.all([searchParams, loadTermContext()]);
  const [items, options] = await Promise.all([loadStock(), stockEvents(activeTerm?.id ?? null)]);
  if (items.length === 0) redirect("/stock");

  let locked: string | null = null;
  let eventId = "";
  if (requested) {
    const event = await db.query.events.findFirst({
      where: eq(events.id, requested),
      with: { term: true },
    });
    if (event) {
      eventId = event.id;
      if (!event.term.isActive) {
        locked = `${event.name} is in a past term, so its count is read-only. Count against the active term instead.`;
        options.push({ id: event.id, name: event.name, date: event.date });
      }
    }
  }

  return (
    <>
      <AppHeader title="Count stock" subtitle="What is physically there" />
      <PageBody>
        <StockCount
          items={items.filter((item) => item.active)}
          events={options}
          eventId={eventId}
          locked={locked}
        />
      </PageBody>
    </>
  );
}

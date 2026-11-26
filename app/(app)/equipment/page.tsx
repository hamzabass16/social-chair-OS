import { StatBlock } from "@/components/app/event-charts";
import { AppHeader } from "@/components/app/app-header";
import { EquipmentScreen } from "@/components/app/equipment-screen";
import { PhotoThumb } from "@/components/app/item-photos";
import { ReportExport } from "@/components/app/report-export";
import { ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { driveFolderLink } from "@/lib/drive-sync";
import { pullList } from "@/lib/equipment";
import { loadEquipment, loadReportData } from "@/lib/equipment-data";
import type { PhotoRef } from "@/lib/photos-data";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";
import { stockEvents } from "@/lib/stock-data";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Equipment" };

/** A row that wraps rather than truncates: a location cut off is no location. */
function Line({ name, detail, value, muted, photo }: { name: string; detail?: string | null; value: string; muted?: boolean; photo?: PhotoRef | null | false }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      {/* The photo shows what to fetch from the attic on build day. `false`: a line with no photo slot, like a rental. */}
      {photo === false ? null : <PhotoThumb photo={photo} />}
      <div className="min-w-0 flex-1">
        <p className="text-body">{name}</p>
        {detail ? <p className="mt-0.5 text-footnote text-text-secondary">{detail}</p> : null}
      </div>
      <span className={`data shrink-0 text-subhead ${muted ? "text-text-tertiary" : "text-text-secondary"}`}>{value}</span>
    </div>
  );
}

/**
 * What the house owns and keeps, and each event's pull list, shaped like
 * Beverage: what the house has, what the event needs, what to rent, and where
 * each thing is. Held in the app, like stock. `?event=` pre-scopes the pull
 * list: the T−9 and T−2 tasks link here.
 */
export default async function EquipmentPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const user = await requireOperator();
  const { event: preferred } = await searchParams;
  const { activeTerm } = await loadTermContext();
  const [{ viewedEvent }, { inventory, rentals, items }, report, events, reportsFolder] = await Promise.all([
    loadEventContext(preferred),
    loadEquipment(),
    loadReportData(),
    stockEvents(activeTerm?.id ?? null),
    driveFolderLink("equipment-reports"),
  ]);
  const canEdit = user.role === "ADMIN";
  const hasList = items.length > 0;

  let pull: React.ReactNode = null;
  if (hasList && !viewedEvent) {
    pull = (
      <ListSection header="Pull list" className="lg:max-w-2xl">
        <p className="px-4 py-3 text-subhead text-text-secondary">Select an event: the pull list follows its floors and theme.</p>
      </ListSection>
    );
  } else if (hasList && viewedEvent) {
    const { fromHouse, toRent } = pullList(items, viewedEvent);
    const unknown = fromHouse.filter((line) => line.owned === null).length;
    const renting = toRent.reduce((sum, line) => sum + (line.rent ?? 0), 0);
    const theme = viewedEvent.theme?.trim() || null;
    const scale = viewedEvent.floors === "ONE" ? "one floor" : "two floors";
    pull = (
      <>
        <div className="mb-8 grid grid-cols-3 overflow-hidden rounded-card bg-surface lg:max-w-2xl">
          <StatBlock label="From the house" value={String(fromHouse.length)} detail="items" />
          <StatBlock label="Not counted" value={String(unknown)} detail={unknown > 0 ? "recount below" : "all counted"} />
          <StatBlock label="To rent" value={String(renting)} detail="from the rental shop" tone="accent" />
        </div>
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
          <ListSection
            header={`Pull list · General${theme ? ` + ${theme}` : ""}`}
            footer={
              theme && fromHouse.every((line) => line.general)
                ? `Nothing recorded for ${theme} yet. Add its decorations below, with where they are stored.`
                : "What the house owns, and where it lives."
            }
          >
            {fromHouse.length === 0 ? (
              <Line name="Nothing recorded" value="" photo={false} />
            ) : (
              fromHouse.map((line) => (
                <Line
                  key={line.id ?? line.name}
                  name={line.name}
                  detail={line.where ?? "Location not recorded"}
                  value={line.owned === null ? "Not counted" : `${line.owned}`}
                  muted={line.owned === null}
                  photo={inventory.find((item) => item.id === line.id)?.photos[0]}
                />
              ))
            )}
          </ListSection>
          <ListSection header={`Rent · ${scale}`} footer="Reserve at the rental shop at T−9; confirm by 5:00 PM at T−2. Collect at 11:45 AM on the day.">
            {toRent.length === 0 ? (
              <Line name={`Nothing to rent for ${scale}`} value="" photo={false} />
            ) : (
              toRent.map((line) => (
                <Line
                  key={line.name}
                  photo={false}
                  name={line.name}
                  detail={line.owned ? `Needs ${line.need}; the house has ${line.owned}` : `Needs ${line.need}`}
                  value={line.rent === 0 ? "None to rent" : `Rent ${line.rent}`}
                  muted={line.rent === 0}
                />
              ))
            )}
          </ListSection>
        </div>
      </>
    );
  }

  return (
    <>
      <AppHeader title="Equipment" subtitle={viewedEvent?.name ?? "Equipment and decorations"} />
      <PageBody>
        <div className="mb-6 px-4 lg:px-0">
          <ReportExport data={report} generatedBy={user.name ?? user.email ?? "An operator"} folderUrl={reportsFolder} />
        </div>
        {pull}
        <EquipmentScreen inventory={inventory} rentals={rentals} events={events.map(({ id, name }) => ({ id, name }))} canEdit={canEdit} />
      </PageBody>
    </>
  );
}

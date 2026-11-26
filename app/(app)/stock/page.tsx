import { AppHeader } from "@/components/app/app-header";
import { ReportExport } from "@/components/app/report-export";
import { StockScreen } from "@/components/app/stock-screen";
import { PageBody } from "@/components/ui/page-body";
import { driveFolderLink } from "@/lib/drive-sync";
import { loadReportData } from "@/lib/equipment-data";
import { requireOperator } from "@/lib/session";
import { loadStock, stockEvents } from "@/lib/stock-data";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Stock" };

/**
 * What the house uses up, per event. Stock is chapter-wide rather than
 * term-scoped — the bottles in the basement do not reset in September — so
 * this page ignores the viewed term, and ties movements to the active term's
 * events only.
 */
export default async function StockPage() {
  const user = await requireOperator();
  const { activeTerm } = await loadTermContext();
  const [items, events, report, reportsFolder] = await Promise.all([loadStock(), stockEvents(activeTerm?.id ?? null), loadReportData(), driveFolderLink("equipment-reports")]);

  return (
    <>
      <AppHeader title="Stock" subtitle="Spirits, mixers and supplies" />
      <PageBody>
        <div className="mb-6 px-4 lg:px-0">
          <ReportExport data={report} generatedBy={user.name ?? user.email ?? "An operator"} folderUrl={reportsFolder} />
        </div>
        <StockScreen items={items} events={events} canEdit={user.role === "ADMIN"} />
      </PageBody>
    </>
  );
}

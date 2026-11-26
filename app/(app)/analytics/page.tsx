import { format, parseISO } from "date-fns";
import { ChartLine, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AnalyticsScope } from "@/components/app/analytics-scope";
import { ArrivalHistory } from "@/components/app/arrival-history";
import { InsightsSection } from "@/components/app/insights-section";
import { AppHeader } from "@/components/app/app-header";
import { ComparisonBars, StatBlock } from "@/components/app/event-charts";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { StatusPill } from "@/components/ui/status";
import { loadAnalytics, type EventFigures } from "@/lib/analytics";
import { computeMetrics, loadCustomMetrics, type MetricCell } from "@/lib/custom-metrics";
import { loadArrivalHistoryView } from "@/lib/arrival-data";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";
import { houseDay } from "@/lib/timeline";

export const metadata = { title: "Analytics" };

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const money = (v: number | null) => (v === null ? "—" : `$${Math.round(v).toLocaleString("en-US")}`);
const count = (v: number | null) => (v === null ? "—" : Math.round(v).toLocaleString("en-US"));
const ratio = (v: number | null) => (v === null ? "—" : `${v.toFixed(2)} : 1`);
const month = (date: string) => format(parseISO(date), "MMM yyyy");

/** "A", "A and B", "A, B and C". */
function names(list: string[]) {
  return list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/**
 * A figure that may be flagged. Comparison is where a reader trusts a number
 * without noticing a chip two columns away, so the flag sits in the cell, with
 * the value: an icon and words for screen readers, never colour alone.
 */
function Figure({
  value,
  flagged,
  show,
}: {
  value: number | null;
  flagged: boolean;
  show: (v: number | null) => string;
}) {
  if (!flagged) return <>{show(value)}</>;
  return (
    <span className="inline-flex items-center gap-1 text-text-secondary">
      <TriangleAlert className="size-3.5 shrink-0 text-warn" aria-hidden />
      {show(value)}
      <span className="sr-only"> (unreliable)</span>
    </span>
  );
}

const COLUMNS: {
  label: string;
  cell: (e: EventFigures) => ReactNode;
}[] = [
  { label: "Invited", cell: (e) => <Figure {...e.invited} show={count} /> },
  { label: "Approved", cell: (e) => <Figure {...e.approved} show={count} /> },
  { label: "Paid", cell: (e) => <Figure {...e.paid} show={count} /> },
  { label: "Revenue", cell: (e) => <Figure {...e.revenue} show={money} /> },
  { label: "Owed", cell: (e) => (e.owed ? <Figure {...e.owed} show={money} /> : "—") },
  { label: "Approval", cell: (e) => <Figure {...e.approvalRate} show={pct} /> },
  { label: "Girl : guy", cell: (e) => ratio(e.submittedRatio) },
];

/** A custom metric's value: a dash says why, and a flag is an icon and words, never colour alone. */
function MetricValue({ cell }: { cell: MetricCell }) {
  if (cell.display === "—" && cell.reason) {
    return (
      <span className="text-text-secondary" title={cell.reason}>
        —<span className="sr-only"> ({cell.reason})</span>
      </span>
    );
  }
  if (!cell.flagged) return <>{cell.display}</>;
  return (
    <span className="inline-flex items-center gap-1 text-text-secondary">
      <TriangleAlert className="size-3.5 shrink-0 text-warn" aria-hidden />
      {cell.display}
      <span className="sr-only"> (unreliable)</span>
    </span>
  );
}

const OPERATIONAL: {
  label: string;
  cell: (e: EventFigures) => ReactNode;
}[] = [
  { label: "Automated", cell: (e) => <Figure {...e.automationRate} show={pct} /> },
  { label: "Decided", cell: (e) => pct(e.decisionCoverage) },
  { label: "Triage decisions", cell: (e) => (e.throughput.decisions > 0 ? count(e.throughput.decisions) : "—") },
  {
    label: "Median per decision",
    cell: (e) => (e.throughput.medianSeconds === null ? "—" : `${e.throughput.medianSeconds}s`),
  },
  { label: "Cleared before doors", cell: (e) => pct(e.throughput.clearedBeforeDoors) },
];

/** A section header and footer around a table, matching ListSection's rhythm. */
function TableSection({
  header,
  footer,
  children,
}: {
  header: string;
  footer: string;
  children: ReactNode;
}) {
  return (
    <section className="mb-8">
      <h2 className="section-header mb-2 px-4">{header}</h2>
      {children}
      <p className="mt-2 px-4 text-footnote text-text-secondary">{footer}</p>
    </section>
  );
}

/** Desktop: one table. Phone: one small section per event — small multiples. */
function EventTable({
  events,
  columns,
}: {
  events: EventFigures[];
  columns: typeof COLUMNS;
}) {
  return (
    <>
      <div className="hidden lg:block">
        <DataTable>
          <DataTableHead>
            <DataTableHeader>Event</DataTableHeader>
            {columns.map((c) => (
              <DataTableHeader key={c.label} align="right">
                {c.label}
              </DataTableHeader>
            ))}
          </DataTableHead>
          <tbody>
            {events.map((e) => (
              <DataTableRow key={e.id}>
                <DataTableCell>
                  <span className="block">{e.name}</span>
                  <span className="text-footnote text-text-secondary">{month(e.date)}</span>
                </DataTableCell>
                {columns.map((c) => (
                  <DataTableCell key={c.label} align="right" mono>
                    {c.cell(e)}
                  </DataTableCell>
                ))}
              </DataTableRow>
            ))}
          </tbody>
        </DataTable>
      </div>
      <div className="lg:hidden">
        {events.map((e) => (
          <ListSection key={e.id} header={`${e.name} · ${month(e.date)}`}>
            {columns.map((c) => (
              <ListRow key={c.label} label={c.label} value={c.cell(e)} />
            ))}
          </ListSection>
        ))}
      </div>
    </>
  );
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  const user = await requireOperator();
  const [{ scope: requested }, { term, events }] = await Promise.all([
    searchParams,
    loadEventContext(),
  ]);
  const scopeKind = requested === "ALL" ? "ALL" : "TERM";
  const arrivals = await loadArrivalHistoryView();
  const metrics = await loadCustomMetrics();
  const data = await loadAnalytics(
    scopeKind === "ALL" ? { kind: "ALL" } : { kind: "TERM", termId: term.viewed?.id ?? null },
  );
  const where = scopeKind === "ALL" ? "all time" : (term.viewed?.label ?? "this term");
  const { funnel } = data;
  const custom = computeMetrics(metrics, data.events);

  // The action that fills an empty term: events past their date, never closed.
  const unclosed = events.filter((e) => e.status !== "COMPLETE" && e.date < houseDay());

  return (
    <>
      <AppHeader title="Analytics" subtitle={scopeKind === "ALL" ? "All time" : term.viewed?.label} />
      <PageBody>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="w-full max-w-sm">
            <AnalyticsScope value={scopeKind} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/analytics/tactics" className="inline-flex min-h-11 items-center text-subhead text-accent-text hover:underline">
              Tactics log
            </Link>
            {user.role === "ADMIN" ? (
              <Link href="/analytics/metrics" className="inline-flex min-h-11 items-center text-subhead text-accent-text hover:underline">
                Custom metrics
              </Link>
            ) : null}
          </div>
        </div>

        {data.events.length === 0 ? (
          <EmptyState
            icon={ChartLine}
            title={`No completed events in ${where}.`}
            instruction={
              unclosed.length > 0
                ? `${names(unclosed.map((e) => e.name))} ${unclosed.length === 1 ? "is" : "are"} past ${unclosed.length === 1 ? "its" : "their"} date and still open. Import each guest list and mark it complete. Switch to All time for past terms.`
                : "Figures here are computed from completed events. Import the guest list after each one and mark it complete. Switch to All time for past terms."
            }
            action={
              <Button variant="secondary" asChild>
                <Link href="/events">Open events</Link>
              </Button>
            }
          />
        ) : (
          <>
            {/* The basis, once, near the top, while the record is thin: fewer
                than three clean events in scope. It goes by itself as events
                are imported; flagged events stay marked in the table. */}
            {data.events.length - data.flagged.length < 3 ? (
            <p className="mb-6 flex items-start gap-2 text-footnote text-text-secondary">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warn" aria-hidden />
              <span>
                {data.events.length} event{data.events.length === 1 ? "" : "s"} with guest data
                {data.flagged.length > 0
                  ? `; ${names(data.flagged)} ${data.flagged.length === 1 ? "has approval figures" : "have approval figures"} under a data-quality note, so anything decided on ${data.flagged.length === 1 ? "it" : "them"} is marked and left out of totals`
                  : ""}
                . A record, not yet a trend — each figure says which events it covers.
              </span>
            </p>
            ) : null}

            {/* The hero. Approval rate describes a decision; the funnel shows
                where the invites — and the money — went. */}
            <ListSection
              header={`Where the invites went · ${where}`}
              footer={`${funnel.events.length === data.events.length ? "All" : `${funnel.events.length} of ${data.events.length}`} events — ${names(funnel.events.map((e) => e.name))}. Before this app the exports recorded approval and payment as one code, so for these events approved and paid are the same figure.`}
            >
              {funnel.events.length === 0 ? (
                <p className="px-4 py-3 text-subhead text-text-secondary">
                  No event in {where} has a reliable approval figure.
                </p>
              ) : (
                <>
                  <ComparisonBars
                    title="People, stage by stage"
                    format={(v) => `${count(v)} · ${pct(funnel.submitted ? v / funnel.submitted : null)}`}
                    rows={[
                      { label: "Submitted", value: funnel.submitted, current: true },
                      { label: "Approved", value: funnel.approved, current: true },
                      { label: "Paid", value: funnel.paid, current: true },
                    ]}
                  />
                  <div className="border-t border-hairline">
                    {/* Not a ListRow: its detail line truncates, and this is the
                        sentence that explains the empty stage. */}
                    <div className="px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-body">Attended</span>
                        <span className="data text-subhead text-text-secondary">
                          {funnel.attended === null ? "—" : count(funnel.attended)}
                        </span>
                      </div>
                      {funnel.attended === null ? (
                        <p className="mt-0.5 text-footnote text-text-secondary">
                          {funnel.attendedIncomplete > 0
                            ? `${funnel.attendedIncomplete === 1 ? "One event has" : `${funnel.attendedIncomplete} events have`} a door count still missing a figure, or disputed by the scanner, so there is no total yet. Finish the counts on the event page.`
                            : "No scanner check-ins and no door count yet. After doors close, enter the counts from the door clicker on the event page under Correct figures."}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-footnote text-text-secondary">
                          {funnel.attendedEvents.length === funnel.events.length
                            ? "Every event here"
                            : `${funnel.attendedEvents.length} of ${funnel.events.length} events: ${names(funnel.attendedEvents)}`}
                          {funnel.attendedByHand === 0
                            ? ", from the scanner."
                            : funnel.attendedByHand === funnel.attendedEvents.length
                              ? ", counted by hand at the door; no scanner check-ins yet."
                              : `; ${funnel.attendedByHand} counted by hand at the door, the rest from the scanner.`}
                          {funnel.attendedIncomplete > 0
                            ? ` ${funnel.attendedIncomplete === 1 ? "One more event is" : `${funnel.attendedIncomplete} more events are`} left out: a door count still missing a figure, or disputed by the scanner.`
                            : ""}
                        </p>
                      )}
                    </div>
                    <ListRow label="Approved revenue" value={money(funnel.revenue)} />
                    <ListRow label="Submitted and unpaid" value={money(funnel.owed)} />
                  </div>
                  <StatBlock
                    label="Approval rate"
                    value={pct(data.approvalRate)}
                    detail="Approved of submitted, pooled across the same events."
                    tone="accent"
                  />
                </>
              )}
            </ListSection>


            <TableSection
              header="Event comparison"
              footer="Figures as resolved on each event page, including manual corrections. Girl to guy is over every submission — not a decision, so it holds for all."
            >
              <EventTable
                events={data.events}
                columns={[
                  ...COLUMNS,
                  ...custom.map((entry) => ({ label: entry.metric.name, cell: (e: EventFigures) => <MetricValue cell={entry.byEvent.get(e.id)!} /> })),
                ]}
              />
              {data.flagged.length > 0 ? (
                <p className="mt-2 flex items-center gap-1.5 px-4 text-footnote text-text-secondary">
                  <TriangleAlert className="size-3.5 shrink-0 text-warn" aria-hidden />
                  Unreliable: under the event&apos;s data-quality note.
                </p>
              ) : null}
            </TableSection>

            {custom.length ? (
              <ListSection
                header={`Custom metrics · ${where}`}
                footer="Each formula run on the summed inputs of the events where every input it uses is present and clean — never an average of the per-event results. Edit them under Custom metrics."
              >
                {custom.map((entry) => (
                  <ListRow
                    key={entry.metric.id}
                    label={entry.metric.name}
                    detail={entry.total.events.length ? `Over ${names(entry.total.events)}` : (entry.total.cell.reason ?? undefined)}
                    value={<MetricValue cell={entry.total.cell} />}
                  />
                ))}
              </ListSection>
            ) : null}

            <ListSection
              header={`Inviter leaderboard · ${where}`}
              footer={`Invites from every event; revenue from the ${data.revenueEvents} whose revenue is reliable. ${data.chapterSeparated ? "The chapter account is its own row — it is not a brother." : "The chapter's own account is not separated from the brothers: set the Instagram account's link to its profile in Settings → Accounts."}${scopeKind === "ALL" ? " Inactive brothers are included here and marked." : " Inactive brothers appear under All time."}`}
            >
              {data.leaderboard.slice(0, 15).map((row, index) => (
                <ListRow
                  key={row.name}
                  leading={
                    <span className="data w-6 shrink-0 text-subhead text-text-secondary">{index + 1}</span>
                  }
                  label={row.name}
                  detail={row.chapterAccount ? "Chapter account" : undefined}
                  value={`${count(row.invites)} · ${money(row.revenue)}`}
                  trailing={row.inactive ? <StatusPill tone="neutral">Inactive</StatusPill> : null}
                />
              ))}
            </ListSection>

            {/* Composition over time: bars, one per event, not a line — a line
                through four points implies a trend four points cannot carry. */}
            <ListSection
              header="Girl to guy, event by event"
              footer="Over every submission. The approved ratio is on the event page, flagged where its decisions are."
            >
              <ComparisonBars
                title="Submitted girl-to-guy"
                format={(v) => ratio(v)}
                rows={data.events
                  .filter((e) => e.submittedRatio !== null)
                  .map((e) => ({
                    label: e.name,
                    sublabel: month(e.date),
                    value: e.submittedRatio ?? 0,
                    current: true,
                  }))}
              />
            </ListSection>

            <TableSection
              header="Operational"
              footer="Automation is the share of approvals the matcher made, with how much of the sheet was decided at all beside it. Triage figures read — until the queue has been worked in this app."
            >
              <EventTable events={data.events} columns={OPERATIONAL} />
            </TableSection>
          </>
        )}

        {/* Every past event, whatever the scope above: the history needs no live event. */}
        {arrivals.length > 0 ? (
          <ListSection
            header="How invites arrive"
            footer="Every past event with guest data, all terms, day by day from T−14 to doors, in house time."
          >
            <ArrivalHistory events={arrivals} />
          </ListSection>
        ) : null}
        <InsightsSection />
      </PageBody>
    </>
  );
}

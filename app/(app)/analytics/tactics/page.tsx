import { Flag } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { AppHeader } from "@/components/app/app-header";
import { DataTable, DataTableCell, DataTableHead, DataTableHeader, DataTableRow } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { requireOperator } from "@/lib/session";
import {
  TACTIC_TYPE_KEYS,
  TACTIC_TYPES,
  VERDICT_KEYS,
  VERDICTS,
  formatMetric,
  formatPercent,
  recordCounts,
  summariseLog,
  type TacticType,
  type Verdict,
} from "@/lib/tactics";
import { loadTacticsLog, type LogRow } from "@/lib/tactics-data";
import { houseTime } from "@/lib/timeline";
import { cn } from "@/lib/utils";

export const metadata = { title: "Tactics log" };

const money = (value: number) => formatMetric("revenue", value);
const month = (date: string) => houseTime(`${date}T12:00:00`, "MMM yyyy");

type VerdictFilter = Verdict | "UNDECIDED";

/**
 * Every tactic ever run, across all terms, newest first, with the record per
 * type. Failures stay in on purpose: a tactic that did not work is the row
 * the next chair most needs.
 */
export default async function TacticsLogPage({ searchParams }: { searchParams: Promise<{ type?: string; verdict?: string }> }) {
  await requireOperator();
  const params = await searchParams;
  const type = (TACTIC_TYPE_KEYS as readonly string[]).includes(params.type ?? "") ? (params.type as TacticType) : null;
  const verdict = ([...VERDICT_KEYS, "UNDECIDED"] as readonly string[]).includes(params.verdict ?? "") ? (params.verdict as VerdictFilter) : null;

  const rows = await loadTacticsLog();
  const filtered = rows.filter((row) => (type === null || row.type === type) && (verdict === null || (verdict === "UNDECIDED" ? row.verdict === null : row.verdict === verdict)));
  const records = summariseLog(rows.map((row) => ({ type: row.type, verdict: row.verdict, lift: row.lift })));

  const href = (next: { type?: TacticType | null; verdict?: VerdictFilter | null }) => {
    const query = new URLSearchParams();
    const t = next.type === undefined ? type : next.type;
    const v = next.verdict === undefined ? verdict : next.verdict;
    if (t) query.set("type", t);
    if (v) query.set("verdict", v);
    const string = query.toString();
    return (string ? `/analytics/tactics?${string}` : "/analytics/tactics") as Route;
  };

  return (
    <>
      <AppHeader title="Tactics log" subtitle="What was tried, and whether it worked" />
      <PageBody>
        {rows.length === 0 ? (
          <ListSection>
            <EmptyState
              icon={Flag}
              title="No tactics yet"
              instruction="Record the first one on an event's page, under Tactics, before its doors open: what you are trying, for whom, and what you expect it to do. After the party, judge it there, and it appears here."
              action={null}
            />
          </ListSection>
        ) : (
          <>
            <ListSection header="The record" footer="Per type, across every term. The lift is the average on each tactic's own target metric, over the ones judged. One party isn't proof: run a tactic more than once before calling it.">
              {records.map((record) => (
                <ListRow
                  key={record.type}
                  label={record.label}
                  detail={`${recordCounts(record)} · ${record.total} ${record.total === 1 ? "tactic" : "tactics"}`}
                  value={record.averageLift === null ? "—" : `${formatPercent(record.averageLift)} avg lift`}
                />
              ))}
            </ListSection>

            <div className="mb-6 grid gap-2">
              <Chips
                label="Type"
                options={[{ value: null, label: "All" }, ...TACTIC_TYPE_KEYS.map((key) => ({ value: key, label: TACTIC_TYPES[key] }))]}
                current={type}
                href={(value) => href({ type: value as TacticType | null })}
              />
              <Chips
                label="Verdict"
                options={[{ value: null, label: "All" }, ...VERDICT_KEYS.map((key) => ({ value: key, label: VERDICTS[key] })), { value: "UNDECIDED", label: "Not yet judged" }]}
                current={verdict}
                href={(value) => href({ verdict: value as VerdictFilter | null })}
              />
            </div>

            {filtered.length === 0 ? (
              <ListSection>
                <p className="px-4 py-3 text-subhead text-text-secondary">No tactic matches these filters. Clear one.</p>
              </ListSection>
            ) : (
              <LogTable rows={filtered} />
            )}
          </>
        )}
      </PageBody>
    </>
  );
}

function Chips({ label, options, current, href }: { label: string; options: { value: string | null; label: string }[]; current: string | null; href: (value: string | null) => Route }) {
  return (
    <div className="flex flex-wrap items-center gap-2 px-4">
      <span className="text-footnote text-text-secondary">{label}</span>
      {options.map((option) => (
        <Link
          key={option.value ?? "all"}
          href={href(option.value)}
          aria-current={current === option.value ? "true" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center rounded-full border px-3 text-subhead",
            current === option.value ? "border-accent bg-accent/15 text-text" : "border-hairline text-text-secondary hover:text-text",
          )}
        >
          {option.label}
        </Link>
      ))}
    </div>
  );
}

const result = (row: LogRow): ReactNode => {
  if (!row.readout) return <span className="text-text-secondary">Not yet read</span>;
  const target = row.readout.target;
  const tone = target.met === null ? "text-warn" : target.met ? "text-accent-text" : "text-danger";
  return (
    <span>
      <span className={cn("font-medium", tone)}>{target.met === null ? "Can't tell" : target.met ? "Met" : "Missed"}</span>
      {target.actual !== null ? <span className="text-text-secondary"> · {formatMetric(row.targetMetric, target.actual)}</span> : null}
    </span>
  );
};

const cost = (row: LogRow) => (row.readout?.cost ? `${money(row.readout.cost.value)}${row.readout.cost.estimated ? " est." : ""}` : "—");

const verdictCell = (row: LogRow) => {
  if (!row.verdict) return <span className="text-text-secondary">Not yet judged</span>;
  const tone = row.verdict === "WORKED" ? "text-accent-text" : row.verdict === "DIDNT_WORK" ? "text-danger" : "text-warn";
  return <span className={cn("font-medium", tone)}>{VERDICTS[row.verdict]}</span>;
};

/** Desktop: one table. Phone: one card per tactic. */
function LogTable({ rows }: { rows: LogRow[] }) {
  return (
    <>
      <div className="hidden lg:block">
        <DataTable>
          <DataTableHead>
            <DataTableHeader>Event</DataTableHeader>
            <DataTableHeader>Tactic</DataTableHeader>
            <DataTableHeader>Hypothesis</DataTableHeader>
            <DataTableHeader>Against the target</DataTableHeader>
            <DataTableHeader align="right">Cost</DataTableHeader>
            <DataTableHeader>Verdict</DataTableHeader>
          </DataTableHead>
          <tbody>
            {rows.map((row) => (
              <DataTableRow key={row.id}>
                <DataTableCell>
                  <Link href={`/events/${row.eventId}` as Route} className="block text-accent-text hover:underline">
                    {row.eventName}
                  </Link>
                  <span className="text-footnote text-text-secondary">{month(row.eventDate)}</span>
                </DataTableCell>
                <DataTableCell>
                  <span className="block">
                    <span className="font-medium">{TACTIC_TYPES[row.type]}</span> · {row.description}
                  </span>
                  {row.recordedAfterDoors ? <span className="text-footnote text-warn">Recorded after the party</span> : null}
                </DataTableCell>
                <DataTableCell>
                  <span className="block">{row.hypothesis}</span>
                  <span className="text-footnote text-text-secondary">{row.targetSentence}</span>
                </DataTableCell>
                <DataTableCell>
                  {result(row)}
                  {row.readout ? <span className="block text-footnote text-text-secondary">{row.readout.target.note}</span> : null}
                </DataTableCell>
                <DataTableCell align="right" mono>
                  {cost(row)}
                </DataTableCell>
                <DataTableCell>
                  {verdictCell(row)}
                  {row.verdictReason ? <span className="block text-footnote text-text-secondary">{row.verdictReason}</span> : null}
                </DataTableCell>
              </DataTableRow>
            ))}
          </tbody>
        </DataTable>
        <p className="mt-2 px-4 text-footnote text-text-secondary">Newest party first. A tactic recorded after doors opened is marked, because its bet was not set in advance.</p>
      </div>
      <div className="lg:hidden">
        {rows.map((row) => (
          <ListSection key={row.id} header={`${row.eventName} · ${month(row.eventDate)}`}>
            <ListRow label={`${TACTIC_TYPES[row.type]} · ${row.description}`} detail={row.recordedAfterDoors ? "Recorded after the party" : undefined} />
            <ListRow label="Hypothesis" detail={`${row.hypothesis} — ${row.targetSentence}`} />
            <ListRow label="Against the target" detail={row.readout?.target.note} value={result(row)} />
            <ListRow label="Cost" value={cost(row)} />
            <ListRow label="Verdict" detail={row.verdictReason ?? undefined} value={verdictCell(row)} />
            <div className="px-4 py-2">
              <Link href={`/events/${row.eventId}` as Route} className="inline-flex min-h-11 items-center text-subhead text-accent-text hover:underline">
                Open the event
              </Link>
            </div>
          </ListSection>
        ))}
      </div>
    </>
  );
}

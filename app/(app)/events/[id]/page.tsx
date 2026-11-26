import { asc, eq } from "drizzle-orm";
import { BarChart3, CalendarRange, Info, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import {
  ComparisonBars,
  StatBlock,
  type ComparisonRow,
} from "@/components/app/event-charts";
import { ApPassword } from "@/components/app/ap-password";
import { LiveArrival, PastEventArrival } from "@/components/app/live-arrival";
import { PostLog } from "@/components/app/post-log";
import { TacticsSection } from "@/components/app/tactics-section";
import { EventCustomMetrics } from "@/components/app/event-custom-metrics";
import { loadPosts } from "@/lib/arrival-data";
import { EventResultsActions } from "@/components/app/event-results-actions";
import {
  CorrectFiguresButton,
  MetricConflicts,
} from "@/components/app/metric-corrections";
import type { OverrideField } from "@/components/app/metric-overrides";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { StatusPill } from "@/components/ui/status";
import { loadPasswordPool } from "@/lib/ap-password";
import { attendance, attendanceNeedsAttention, checkedInHeadcount, describeAttendance } from "@/lib/attendance";
import { db } from "@/lib/db";
import {
  events,
  users,
  DOOR_METRICS,
  OVERRIDABLE_METRICS,
  type MetricKey,
} from "@/lib/db/schema";
import {
  loadMetricOverrides,
  METRIC_LABELS,
  metricShape,
  resolveMetrics,
  type ResolvedMetrics,
} from "@/lib/event-metrics";
import {
  describeDistance,
  nearestComparableEvents,
} from "@/lib/event-planning";
import { loadGuests, toMetricsRow } from "@/lib/guests";
import { computeMetrics } from "@/lib/ingest/metrics";
import { requireOperator } from "@/lib/session";
import { pickBaseline, tacticLocked } from "@/lib/tactics";
import { baselineCandidates, loadTacticsFor, loadTacticViews } from "@/lib/tactics-data";
import { houseDay, houseTime } from "@/lib/timeline";
import { format, parseISO } from "date-fns";

export const metadata = { title: "Event" };

/**
 * The hub for one event: what it is, what it produced, and what it produced
 * relative to the events either side of it.
 *
 * Figures come from guest rows where an import exists, and from the stored
 * `EventMetrics` where a chair typed them in. The page says which, because a
 * hand-entered number and a parsed one deserve different amounts of trust.
 */
export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireOperator();

  const event = await loadEvent(id);
  if (!event) notFound();

  // The event's own term decides, not the term selected in the header: a past
  // party reached from the calendar or a bookmark is history.
  const readOnly = !event.term.isActive;
  const canEdit = user.role === "ADMIN" && !readOnly;
  const apPool = await loadPasswordPool(event.termId, event.id);
  const apSetBy = event.apPasswordSetBy
    ? await db.query.users.findFirst({
        where: eq(users.id, event.apPasswordSetBy),
        columns: { name: true, email: true },
      })
    : null;
  const [guests, posts, overrides, tacticRows] = await Promise.all([
    loadGuests(event.id),
    loadPosts(event.id),
    loadMetricOverrides(event.id),
    loadTacticsFor(event.id),
  ]);
  const candidates = await baselineCandidates(event, tacticRows.flatMap((row) => row.baselineEventIds));
  const tacticViews = await loadTacticViews(event, tacticRows);
  // The event's own snapshotted tariff: what a free entry costs the house.
  const priceFor = (field: "girls" | "guys") => {
    const rule = event.pricingRules.find((entry) => entry.appliesToField === field);
    return rule ? Number(rule.unitPrice) : null;
  };
  const computed =
    guests.length > 0
      ? computeMetrics(guests.map(toMetricsRow))
      : null;
  // The scanner's check-ins, once the ticketing system sends them.
  const checkedIn = checkedInHeadcount(guests);

  const stored = event.metrics;
  // A door count entered by hand is a result too: a darty with no guest list
  // still has a door, and its figures must be reachable to enter and to read.
  const hasFigures = computed !== null || stored?.totalInvites !== null || overrides.length > 0;

  const dateLabel = format(parseISO(event.date), "EEEE d MMMM yyyy");
  const kind = event.type === "PARTY" ? "Party" : "Darty";
  const floors = event.floors === "TWO" ? "Two floors" : "One floor";

  return (
    <>
      <AppHeader
        title={event.name}
        subtitle={`${dateLabel} · ${kind} · ${floors}`}
      />
      <PageBody>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <StatusPill
            tone={
              event.status === "COMPLETE"
                ? "neutral"
                : event.status === "LIVE"
                  ? "ok"
                  : "info"
            }
          >
            {event.status === "COMPLETE"
              ? "Complete"
              : event.status === "LIVE"
                ? "Live"
                : "Planned"}
          </StatusPill>
          {readOnly ? <StatusPill tone="neutral">Read-only · {event.term.label} has ended</StatusPill> : null}
          {event.theme ? (
            <span className="text-subhead text-text-secondary">
              {event.theme}
            </span>
          ) : null}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" size="sm" asChild>
              <Link href="/timeline">
                <CalendarRange className="size-4" aria-hidden />
                Timeline
              </Link>
            </Button>
            <Button variant="secondary" size="sm" asChild>
              <Link href="/roster">
                <Users className="size-4" aria-hidden />
                Roster
              </Link>
            </Button>
          </div>
        </div>

        {/*
          Also here, not only on T−0: in practice the password gets set when the
          guest list goes out, and this is the page a chair is on for that.
        */}
        <div className="mb-6">
          <ApPassword
            eventId={event.id}
            password={event.apPassword}
            setAt={
              event.apPasswordSetAt
                ? houseTime(event.apPasswordSetAt, "d MMM 'at' h:mm a")
                : null
            }
            setBy={apSetBy?.name ?? apSetBy?.email ?? null}
            availableCount={apPool.available.length}
            usedCount={apPool.used.length}
            poolSize={apPool.pool.length}
            canEdit={canEdit}
          />
        </div>

        {/* Upcoming or live: this event against history, from when invites open. */}
        {event.date >= houseDay() ? (
          <ListSection header="Invites">
            <LiveArrival event={event} />
          </ListSection>
        ) : null}

        <PostLog
          eventId={event.id}
          canEdit={canEdit}
          posts={posts.map((post) => ({ id: post.id, channel: post.channel, postedAt: post.postedAt.toISOString(), link: post.link }))}
        />

        <TacticsSection
          eventId={event.id}
          canEdit={canEdit}
          termEnded={readOnly}
          locked={tacticLocked(event)}
          tactics={tacticViews}
          candidates={candidates.map((candidate) => ({ id: candidate.id, name: candidate.name, date: candidate.date, type: candidate.type }))}
          defaults={{
            baselineEventIds: pickBaseline(event, candidates).map((candidate) => candidate.id),
            girlsPrice: priceFor("girls"),
            guysPrice: priceFor("guys"),
          }}
        />

        {hasFigures ? <EventCustomMetrics event={event} /> : null}

        {hasFigures ? (
          <Figures
            event={event}
            computed={computed}
            stored={stored}
            guestCount={guests.length}
            checkedIn={checkedIn}
            overrides={overrides}
            canEdit={canEdit}
          />
        ) : (
          <ListSection>
            <EmptyState
              icon={BarChart3}
              title="No results yet"
              instruction={
                readOnly
                  ? `${event.term.label} has ended, so this event is read-only.`
                  : canEdit
                    ? "Import the guest list to see invites, approvals, revenue, and how this event compares to the ones either side of it."
                    : "The chair imports the guest list here; the figures appear once it is in."
              }
              action={
                !canEdit ? null : (
                  <EventResultsActions
                    eventId={event.id}
                    hasImport={false}
                    guestCount={0}
                  />
                )
              }
            />
          </ListSection>
        )}
      </PageBody>
    </>
  );
}

/* ── Figures ─────────────────────────────────────────────────────────────── */

function loadEvent(id: string) {
  return db.query.events.findFirst({
    where: eq(events.id, id),
    with: { metrics: true, term: true, pricingRules: true },
  });
}

type EventRecord = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;

async function Figures({
  event,
  computed,
  stored,
  guestCount,
  checkedIn,
  overrides,
  canEdit,
}: {
  event: EventRecord;
  computed: ReturnType<typeof computeMetrics> | null;
  stored: EventRecord["metrics"];
  guestCount: number;
  /** The scanner's check-ins as a headcount, or null when no row has one. */
  checkedIn: number | null;
  overrides: Awaited<ReturnType<typeof loadMetricOverrides>>;
  canEdit: boolean;
}) {
  const resolved = resolveMetrics({ computed, stored, overrides });
  const at = (key: MetricKey) => resolved.byKey[key];
  const valueOf = (key: MetricKey) => at(key)?.value ?? null;

  // The door: what the clicker counted, and the attendance built from it or
  // from the scanner. The same rule Analytics applies (`lib/attendance.ts`).
  const doors = attendance(checkedIn, {
    doorGirls: valueOf("doorGirls"),
    doorGuys: valueOf("doorGuys"),
    sororityGirls: valueOf("sororityGirls"),
  });
  const doorEntered = DOOR_METRICS.some((key) => valueOf(key) !== null);
  // The guest-list figures were typed in only if a non-door override exists:
  // door counts are always by hand and say nothing about the list.
  const guestListKeys = OVERRIDABLE_METRICS.filter((key) => !(DOOR_METRICS as readonly MetricKey[]).includes(key));
  const guestListByHand = guestListKeys.some((key) => at(key)?.source === "MANUAL");
  // Door counts alone are not a guest list: the Results footer must not then
  // claim a sheet nobody recorded from.
  const guestListEmpty = guestListKeys.every((key) => valueOf(key) === null);

  const totalInvites = valueOf("totalInvites");
  const approvedGuests = valueOf("approvedGuests");
  const approvedRevenue = valueOf("approvedRevenue");
  const walkInRevenue = valueOf("walkInRevenue");
  const girls = valueOf("girls");
  const guys = valueOf("guys");
  const approvalRate = valueOf("approvalRate");
  const ratio = valueOf("ratio");

  const attribution = (key: MetricKey) => {
    const metric = at(key);
    if (!metric || metric.source !== "MANUAL") return undefined;
    const who = metric.setBy ?? "an operator";
    const when = metric.setAt
      ? houseTime(metric.setAt, "d MMM")
      : null;
    return `Entered by ${who}${when ? `, ${when}` : ""}`;
  };

  const comparables = await loadComparables(event);
  const termAverage = await loadTermAverage(event.termId, event.id);

  const money = (value: number | null) =>
    value === null ? "—" : `$${Math.round(value).toLocaleString()}`;
  const percent = (value: number | null) =>
    value === null ? "—" : `${Math.round(value * 100)}%`;

  const comparisonRows: ComparisonRow[] = [
    {
      label: event.name,
      sublabel: "this event",
      value: approvedGuests ?? 0,
      current: true,
    },
    ...comparables.map((row) => ({
      label: row.name,
      sublabel: row.distance,
      value: row.approvedGuests,
    })),
  ];
  if (termAverage !== null) {
    comparisonRows.push({
      label: "Term average",
      sublabel: `${event.term?.label ?? ""}`.trim() || undefined,
      value: Math.round(termAverage),
    });
  }

  return (
    <div className="space-y-6">
      {/*
        The reason sits above the figures rather than beside each one. Repeating
        a sentence under five numbers reads as five problems; stating it once and
        marking the affected numbers reads as what it is.
      */}
      {resolved.note && resolved.affects.length === 0 ? (
        // A note that flags nothing is how the figures were counted, not a warning.
        <div className="flex gap-3 rounded-card border border-hairline bg-surface px-4 py-3">
          <Info className="mt-0.5 size-4 shrink-0 text-text-secondary" aria-hidden />
          <div className="min-w-0 text-subhead">
            <p className="font-medium">How these figures are counted</p>
            <p className="mt-1 text-footnote text-text-secondary">{resolved.note}</p>
          </div>
        </div>
      ) : resolved.note ? (
        <div className="flex gap-3 rounded-card border border-warn/40 bg-warn/10 px-4 py-3">
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-warn"
            aria-hidden
          />
          <div className="min-w-0 text-subhead">
            <p className="font-medium">Some figures here are unreliable</p>
            <p className="mt-1 text-footnote text-text-secondary">
              {resolved.note}
            </p>
            <p className="mt-1 text-footnote text-text-tertiary">
              Affected:{" "}
              {resolved.affects
                .map((key) => METRIC_LABELS[key])
                .join(", ")}
              .
            </p>
          </div>
        </div>
      ) : null}

      <MetricConflicts
        eventId={event.id}
        readOnly={!canEdit}
        conflicts={resolved.conflicts.map((row) => ({
          label: METRIC_LABELS[row.key],
          manual: formatMetric(row.key, row.value),
          computed: formatMetric(row.key, row.supersededValue),
        }))}
        fields={overridableFields(resolved)}
      />

      {/* Exactly one hero figure on the page. */}
      <ListSection
        header="Results"
        footer={
          computed
            ? `Computed from ${guestCount.toLocaleString()} imported submissions.`
            : guestListByHand
              ? "Entered by hand. No guest rows behind these figures."
              : guestListEmpty
                ? "No guest list yet. Import it, or enter the figures by hand under Correct figures."
                : "Recorded from the guest list sheet."
        }
      >
        <div className="grid grid-cols-2 gap-px bg-hairline sm:grid-cols-3">
          <div className="col-span-2 bg-surface sm:col-span-1">
            <StatBlock
              large
              label="Approval rate"
              value={percent(approvalRate)}
              unreliable={at("approvalRate")?.flagged}
              detail={
                approvedGuests !== null && totalInvites !== null
                  ? `${approvedGuests.toLocaleString()} of ${totalInvites.toLocaleString()}`
                  : undefined
              }
              tone="accent"
            />
          </div>
          <div className="bg-surface">
            <StatBlock
              label="Approved revenue"
              value={money(approvedRevenue)}
              unreliable={at("approvedRevenue")?.flagged}
              manual={attribution("approvedRevenue")}
              detail={
                /*
                 * Coverage first when it is poor. An unrecorded price is summed
                 * as zero, so a figure built from a handful of priced rows is
                 * not merely approximate, it is *low* — and saying so is the
                 * same rule as decisionCoverage beside the approval rate.
                 * The historical exports price only a few rows per event, so
                 * this is the normal case for them rather than the exception.
                 */
                computed &&
                computed.revenueCoverage !== null &&
                computed.revenueCoverage < 1
                  ? `Partial — only ${computed.pricedApprovals} of ${approvedGuests ?? "?"} approved rows carry a price. Unpriced rows count as zero, so the real figure is higher.`
                  : computed && computed.submittedRevenue > 0
                    ? `${money(computed.submittedRevenue)} submitted`
                    : walkInRevenue !== null
                      ? `${money(walkInRevenue)} at the door`
                      : undefined
              }
            />
          </div>
          <div className="bg-surface">
            <StatBlock
              label="Girl to guy"
              value={ratio === null ? "—" : `${ratio.toFixed(2)}:1`}
              unreliable={at("ratio")?.flagged}
              detail={
                girls !== null && guys !== null
                  ? `${girls.toLocaleString()} / ${guys.toLocaleString()} approved`
                  : undefined
              }
            />
          </div>
        </div>
      </ListSection>

      {/*
        The door. Nothing computes these: the clicker's counts are typed in
        after doors close, and until then the block says what to enter rather
        than showing zeros. Attended comes from them, or from the scanner once
        the ticketing system sends check-ins; the sentence under it says which.
      */}
      <ListSection
        header="At the door"
        footer="From the door clicker, after doors close, under Correct figures. Sorority girls are counted apart from door girls and from free entries, so a promo's cost never includes them. The scanner's check-ins take over once the ticketing system is live."
      >
        {!doorEntered && doors.source === null ? (
          <p className="px-4 py-3 text-subhead text-text-secondary">
            Nothing entered yet. After doors close, enter the counts from the
            door clicker under <span className="font-medium text-text">Correct figures</span>: door girls, door guys,
            sorority girls (0 if none) and free entries.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-px bg-hairline sm:grid-cols-3 lg:grid-cols-5">
            <div className="col-span-2 bg-surface sm:col-span-1">
              <StatBlock
                label="Attended"
                value={doors.value === null ? "—" : doors.value.toLocaleString()}
                detail={describeAttendance(doors) ?? "Enter door girls or door guys to count attendance by hand."}
                tone={attendanceNeedsAttention(doors) ? "warn" : undefined}
              />
            </div>
            {DOOR_METRICS.map((key) => (
              <div key={key} className="bg-surface">
                <StatBlock
                  label={METRIC_LABELS[key]}
                  value={formatMetric(key, valueOf(key))}
                  detail={valueOf(key) === null ? "Not entered" : undefined}
                  manual={attribution(key)}
                />
              </div>
            ))}
          </div>
        )}
      </ListSection>

      {computed ? (
        <>
          <ListSection
            header="Automation"
            footer="Every manual approval is a case the e-transfer matcher should eventually handle by itself."
          >
            <div className="grid grid-cols-2 gap-px bg-hairline">
              <div className="bg-surface">
                <StatBlock
                  label="Matched automatically"
                  value={
                    computed.automationRate === null
                      ? "—"
                      : `${Math.round(computed.automationRate * 100)}%`
                  }
                  unreliable={at("automationRate")?.flagged}
                  detail={`${computed.autoApprovals} auto, ${computed.manualApprovals} by hand`}
                />
              </div>
              <div className="bg-surface">
                <StatBlock
                  label="Decided at all"
                  value={
                    computed.decisionCoverage === null
                      ? "—"
                      : `${Math.round(computed.decisionCoverage * 100)}%`
                  }
                  detail={describeCoverage(
                    computed.decisionCoverage,
                    computed.submissions,
                  )}
                  tone={
                    computed.decisionCoverage !== null &&
                    computed.decisionCoverage < 0.6
                      ? "warn"
                      : undefined
                  }
                />
              </div>
            </div>
          </ListSection>

          {event.date < houseDay() ? (
            <ListSection>
              <PastEventArrival eventId={event.id} />
            </ListSection>
          ) : null}
        </>
      ) : null}

      {comparisonRows.length > 1 ? (
        <ListSection footer="Comparables are the events closest in the calendar from other terms — the same slot in the year, not the same name.">
          <ComparisonBars
            title="Approved guests against neighbours"
            rows={comparisonRows}
            format={(value) => value.toLocaleString()}
          />
        </ListSection>
      ) : null}

      {computed && computed.inviters.length > 0 ? (
        <ListSection
          header="Who brought whom"
          footer="Names as written on the form. Spellings are merged; the chapter account is counted as an inviter because it is one."
        >
          <ul className="divide-y divide-hairline">
            {computed.inviters.slice(0, 12).map((inviter) => (
              <li
                key={inviter.name}
                className="flex items-baseline gap-3 px-4 py-2.5"
              >
                <span className="min-w-0 flex-1 truncate text-subhead">
                  {inviter.name}
                </span>
                {/* The mix is context; on a phone the name needs the room. */}
                <span className="data hidden shrink-0 text-footnote text-text-secondary tabular-nums sm:inline">
                  {inviter.girls}f / {inviter.guys}m
                </span>
                <span className="data w-12 shrink-0 text-right text-subhead tabular-nums">
                  {inviter.invites}
                </span>
                <span className="data w-16 shrink-0 text-right text-footnote text-text-secondary tabular-nums">
                  ${Math.round(inviter.revenue).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </ListSection>
      ) : null}

      {!canEdit ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <EventResultsActions
            eventId={event.id}
            hasImport={computed !== null}
            guestCount={guestCount}
          />
          <CorrectFiguresButton
            eventId={event.id}
            fields={overridableFields(resolved)}
          />
        </div>
      )}
    </div>
  );
}

/** One figure, formatted the way its kind of figure reads. */
function formatMetric(key: MetricKey, value: number | null) {
  if (value === null) return "—";
  switch (metricShape(key)) {
    case "money":
      return `$${Math.round(value).toLocaleString()}`;
    case "rate":
      return key === "ratio"
        ? `${value.toFixed(2)}:1`
        : `${Math.round(value * 100)}%`;
    default:
      return value.toLocaleString();
  }
}

/** The rows the corrections sheet edits, each carrying what it would replace. */
function overridableFields(resolved: ResolvedMetrics): OverrideField[] {
  return OVERRIDABLE_METRICS.map((key) => {
    const metric = resolved.byKey[key];
    const manual = metric?.source === "MANUAL";
    return {
      key,
      label: METRIC_LABELS[key],
      group: (DOOR_METRICS as readonly MetricKey[]).includes(key) ? ("At the door" as const) : ("Guest list" as const),
      shape: metricShape(key) === "money" ? ("money" as const) : ("count" as const),
      computed: manual ? (metric?.supersededValue ?? null) : (metric?.value ?? null),
      manual: manual ? (metric?.value ?? null) : null,
      reason: metric?.reason ?? null,
      setBy: metric?.setBy ?? null,
      setAt: metric?.setAt ? houseTime(metric.setAt, "d MMM yyyy") : null,
    };
  });
}

/**
 * Says what the automation rate is a rate *of*.
 *
 * The rate is computed over rows that were actually decided, so the share that
 * never was is the sample size and belongs beside it — the same rule the pacing
 * curve and show rate follow. The wording has to stay true across the range: at
 * 69% coverage "most of this sheet was never processed" is simply false.
 */
function describeCoverage(coverage: number | null, submissions: number) {
  if (coverage === null) return undefined;
  const untouched = Math.round((1 - coverage) * 100);
  if (untouched === 0) {
    return `Every one of ${submissions.toLocaleString()} submissions`;
  }
  return `${untouched}% were never actioned — the rate beside this covers the rest`;
}

/* ── Comparison data ─────────────────────────────────────────────────────── */

async function loadComparables(event: EventRecord) {
  const all = await db.query.events.findMany({
    orderBy: [asc(events.date)],
    with: { metrics: true },
  });

  const withResults = all.filter(
    (candidate) =>
      candidate.id !== event.id &&
      candidate.metrics?.approvedGuests !== null &&
      candidate.metrics?.approvedGuests !== undefined,
  );

  return nearestComparableEvents(withResults, event.date, event.termId).map(
    (match) => ({
      name: match.event.name,
      distance: describeDistance(match.daysApart, match.isEarlier),
      approvedGuests: Number(match.event.metrics?.approvedGuests ?? 0),
    }),
  );
}

async function loadTermAverage(termId: string, excludeEventId: string) {
  const termEvents = await db.query.events.findMany({
    where: eq(events.termId, termId),
    with: { metrics: true },
  });

  const values = termEvents
    .filter((row) => row.id !== excludeEventId)
    .map((row) => row.metrics?.approvedGuests)
    .filter((value): value is number => value !== null && value !== undefined);

  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

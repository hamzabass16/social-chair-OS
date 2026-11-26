import "server-only";

import { format, parseISO } from "date-fns";
import {
  Check,
  CircleAlert,
  CircleCheck,
  CalendarClock,
  DatabaseBackup,
  Flag,
  KeyRound,
  ScrollText,
  TriangleAlert,
  Upload,
  Users,
  type LucideIcon,
  BookOpen,
} from "lucide-react";
import { eq, isNotNull } from "drizzle-orm";
import type { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { ListLinkRow, ListRow, ListSection } from "@/components/ui/list";
import { countPendingRequests } from "@/lib/access-requests";
import { loadEventFigures } from "@/lib/analytics";
import { loadBackupStanding } from "@/lib/backup";
import { batchesFor, mixerShortfall, SERVINGS_PER_GUEST_DEFAULT, stockPlan } from "@/lib/beverage";
import { loadBeverageFacts } from "@/lib/sync";
import { countPendingGreens } from "@/lib/greens";
import { loadManualNotices } from "@/lib/manual-follow";
import { countDifferences } from "@/lib/sync";
import { termAlert } from "@/lib/term-rules";
import { loadGuestDefaults } from "@/lib/beverage-defaults";
import {
  leftoverCounted,
  loadDashboard,
  loadEventTasks,
  loadRunwayTasks,
  loadUnimported,
  type RunwayTask,
} from "@/lib/dashboard";
import { DashboardCalendar } from "@/components/app/dashboard-calendar";
import { daysBetween, ghostAlert, holidayOrderNote, nextExpected, shiftMonth, type DayState } from "@/lib/calendar";
import { createHref, loadCalendarMonth, loadExpected, planningFor } from "@/lib/calendar-data";
import { db } from "@/lib/db";
import { brothers, events, syncedDocuments } from "@/lib/db/schema";
import { loadEquipment } from "@/lib/equipment-data";
import { pullList } from "@/lib/equipment";
import { loadHandover } from "@/lib/handover";
import { photoStorage } from "@/lib/photos-data";
import { guideHref } from "@/lib/guide";
import { formatBytes, FREE_DATABASE_BYTES, storageStanding } from "@/lib/storage";
import { liveReplacements } from "@/lib/reference/documents";
import { inviterKey } from "@/lib/ingest/metrics";
import { loadPacingForecast } from "@/lib/pacing";
import { LiveArrival } from "@/components/app/live-arrival";
import { loadPreDoors } from "@/lib/pre-doors";
import { loadRoster, validateRoster } from "@/lib/roster";
import { loadBeverageStock } from "@/lib/stock-data";
import { formatTimeOfDay, houseDay, houseTime, offsetHeading, offsetLabel, offsetSlug, resolveDate } from "@/lib/timeline";
import { loadTriageQueue, loadUnpaid } from "@/lib/triage";
import { cn } from "@/lib/utils";

/*
 * The Dashboard's cards. Each is an async server component rendered in its own
 * Suspense boundary, and each returns null when the runway does not make it
 * matter yet — the page never shows a card to say there is nothing to show.
 */

const tDate = (eventId: string, offset: number) =>
  `/timeline/${offsetSlug(offset)}?event=${eventId}` as Route;

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "2 d 4 h", "3 h 20 min", "12 min". */
function remaining(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes % 60} min`;
  return `${minutes} min`;
}

/** When a task is due, in the Manual's terms: its time, or its T-date. */
function when(task: Pick<RunwayTask, "timeOfDay" | "dayOffset">) {
  return formatTimeOfDay(task.timeOfDay) ?? offsetLabel(task.dayOffset);
}

export function CardSkeleton({ title }: { title: string }) {
  return (
    <ListSection header={title} className="mb-0">
      <div className="h-28 animate-pulse bg-surface-2/40 motion-reduce:animate-none" aria-hidden />
    </ListSection>
  );
}

/* ── Alerts ──────────────────────────────────────────────────────────────── */

type Alert = { tone: "danger" | "warn" | "neutral"; icon: LucideIcon; href: Route; title: string; detail: string; command?: string; guide?: string };

export async function Alerts({ admin }: { admin: boolean }) {
  const { next, phase } = await loadDashboard();
  const [runway, unimported, backup, handover, requests, triage, preDoors, roster, manual, greens, allTerms, sync, replaced, storage] = await Promise.all([
    loadRunwayTasks(),
    loadUnimported(),
    admin ? loadBackupStanding() : null,
    admin ? loadHandover() : null,
    admin ? countPendingRequests() : 0,
    next ? loadTriageQueue(next.id) : null,
    next && phase.night ? loadPreDoors(next.id) : null,
    next && phase.roster ? loadRoster(next.id).then(validateRoster) : null,
    admin ? loadManualNotices() : [],
    admin ? countPendingGreens() : 0,
    db.query.terms.findMany({ columns: { label: true, startsOn: true, endsOn: true, isActive: true } }),
    admin ? countDifferences() : null,
    admin ? db.query.syncedDocuments.findMany({ where: isNotNull(syncedDocuments.replacementReason), columns: { slug: true, replacementReason: true } }) : [],
    admin ? photoStorage() : null,
  ]);
  const now = new Date();
  const today = houseDay();
  const alerts: Alert[] = [];

  // One alert per missed deadline, until there are enough that a list of them
  // is noise: then one per event, and Today lists them.
  const missed = runway.filter(
    (task) => task.isHardDeadline && !task.done && (task.dueAt ? task.dueAt < now : task.overdue),
  );
  for (const eventId of new Set(missed.map((task) => task.event.id))) {
    const own = missed.filter((task) => task.event.id === eventId);
    if (own.length > 2) {
      alerts.push({
        tone: "danger",
        icon: TriangleAlert,
        href: tDate(eventId, own[0].dayOffset),
        guide: "timeline",
        title: `${own.length} hard deadlines missed.`,
        detail: `${own[0].event.name}, from ${offsetLabel(own[0].dayOffset)}. Each is listed under Today.`,
      });
      continue;
    }
    for (const task of own) {
      alerts.push({
        tone: "danger",
        icon: TriangleAlert,
        href: tDate(task.event.id, task.dayOffset),
        guide: "timeline",
        title: `Hard deadline missed: ${task.title}`,
        detail: `${task.event.name} · ${offsetLabel(task.dayOffset)}${task.timeOfDay ? `, ${formatTimeOfDay(task.timeOfDay)}` : ""}`,
      });
    }
  }
  if (preDoors && !preDoors.ready) {
    alerts.push({
      tone: "danger",
      icon: CircleAlert,
      href: `/doors?event=${next!.id}` as Route,
      guide: "pre-doors",
      title: "Not ready for doors.",
      detail: `${preDoors.done} of ${preDoors.total} pre-doors checks done.`,
    });
  }
  if (next && roster && roster.percent < 100) {
    alerts.push({
      tone: "warn",
      icon: Users,
      href: `/roster?event=${next.id}` as Route,
      guide: "roster",
      title: `Roster ${roster.percent}% filled.`,
      detail: `${plural(roster.empty.length + roster.understaffed.length, "post")} short for ${next.name}. Fill it before T−0.`,
    });
  }
  if (next && triage && triage.pending > 0) {
    alerts.push({
      tone: "neutral",
      icon: ScrollText,
      href: `/guests?event=${next.id}` as Route,
      guide: "guests",
      title: `${plural(triage.pending, "row")} need a decision.`,
      detail: `${next.name}. Twenty minutes clears a pile.`,
    });
  }
  if (requests > 0) {
    alerts.push({
      tone: "neutral",
      icon: KeyRound,
      href: "/more/access",
      guide: "access",
      title: `${plural(requests, "access request")} waiting.`,
      detail: "Approve or deny it in Settings → Access.",
    });
  }
  if (backup?.due) {
    alerts.push({
      tone: "warn",
      icon: DatabaseBackup,
      href: "/more/backup",
      guide: "backup",
      title: backup.never
        ? "No backup has ever been taken."
        : backup.behindSchema
          ? "The database has changed shape since the last backup."
          : `Last backup was ${backup.olderThanDays} days ago.`,
      detail: "One click downloads everything that cannot be rebuilt from the repository.",
    });
  }
  // Started but unfinished looks done, which is worse than not started.
  if (handover?.started && !handover.complete) {
    alerts.push({
      tone: "warn",
      icon: TriangleAlert,
      href: "/more/handover",
      guide: "handover",
      title: "Handover unfinished.",
      detail: `${handover.done} of ${handover.total} steps done. The accounts stay under one person until the rest are.`,
    });
  }
  // Nothing rolls a term over by itself: say so before the app runs on last year.
  const rollover = termAlert(allTerms, today);
  if (rollover) {
    alerts.push({
      tone: rollover.kind === "uncovered" ? "danger" : "warn",
      icon: CalendarClock,
      href: "/more/terms",
      guide: "terms",
      title: rollover.kind === "uncovered" ? "No term covers today." : `${rollover.label} ends in ${plural(rollover.daysLeft, "day")}.`,
      detail:
        rollover.kind === "uncovered"
          ? "Create this year's term in Settings → Terms. It defaults from the last one."
          : "Create the next term in Settings → Terms. It defaults from this one: one confirmation.",
    });
  }
  // One line for every difference between the app and the documents; the review screen resolves them.
  if (sync && sync.differences + sync.justifications + sync.edits > 0) {
    alerts.push({
      tone: "neutral",
      icon: BookOpen,
      href: "/more/sync",
      guide: "sync-review",
      title: sync.differences
        ? `${plural(sync.differences, "difference")} between the app and the documents.`
        : sync.justifications
          ? `${plural(sync.justifications, "change")} waiting for the Change Log.`
          : `${plural(sync.edits, "edit")} to paste into the Manual.`,
      detail: sync.differences && sync.justifications ? `And ${plural(sync.justifications, "change")} waiting for the Change Log. Resolve them in Sync review.` : "Resolve them in Sync review, one step each.",
    });
  }
  // A document the sync could not read reports no differences at all: say so, or it looks in step.
  if (sync && sync.unreadable.length > 0) {
    alerts.push({
      tone: "warn",
      icon: TriangleAlert,
      href: "/more/sync",
      guide: "sync-review",
      title: `${plural(sync.unreadable.length, "document section")} could not be read, so changes to ${sync.unreadable.length === 1 ? "it" : "them"} are not seen.`,
      detail: sync.unreadable.join(" · "),
    });
  }
  // Photos are what fill the free database: said at 60%, well before it stops taking writes.
  const space = storage ? storageStanding(storage.databaseBytes) : null;
  if (storage && space && space.level !== "ok") {
    alerts.push({
      tone: space.level === "full" ? "danger" : "warn",
      icon: TriangleAlert,
      href: "/more",
      guide: "settings",
      title: `The database is ${Math.round(space.share * 100)}% full.`,
      detail: `${formatBytes(storage.databaseBytes)} of the free plan's ${formatBytes(FREE_DATABASE_BYTES)}, ${formatBytes(storage.photoBytes)} of it photos, on this branch alone; the preview branch counts too. Remove photos you do not need, or plan a paid plan.`,
    });
  }
  for (const doc of liveReplacements(replaced)) {
    alerts.push({ tone: "warn", icon: TriangleAlert, href: "/more/documents", guide: "documents", title: doc.replacementReason!, detail: "The app is still reading the old copy. Switch it in Settings → Documents." });
  }
  if (greens > 0) {
    alerts.push({
      tone: "neutral",
      icon: KeyRound,
      href: "/more/greens",
      guide: "the-greens",
      title: `${plural(greens, "new Green")} to review.`,
      detail: "Nothing is drawn as an AP password until it is approved.",
    });
  }
  // A part of the Manual that could not be read: a change to it cannot be seen.
  for (const notice of manual) {
    alerts.push({ tone: "warn", icon: BookOpen, href: "/reference/manual" as Route, title: notice.text, detail: "" });
  }
  for (const item of (await loadExpected()).items) {
    const alert = ghostAlert(item, today);
    if (!alert || !item.lastYear) continue;
    const holiday = holidayOrderNote(item);
    alerts.push({
      tone: alert.urgent ? "danger" : "warn",
      icon: CalendarClock,
      href: calendarHref(item),
      title: `${item.name} isn't scheduled.`,
      detail: `Last year it ran on ${format(parseISO(item.lastYear.date), "d MMM")}. Planning should start by ${format(parseISO(alert.planningStarts), "d MMM")}.${holiday ? " Its T−14 is over the holidays: order the Grain spirit before the break." : ""}`,
    });
  }
  for (const event of unimported) {
    alerts.push({
      tone: "warn",
      icon: Upload,
      href: `/events/${event.id}` as Route,
      guide: "the-event-page",
      title: `${event.name}: results not imported.`,
      detail: "Import the guest list export. The forecast and beverage defaults learn from it.",
    });
  }

  if (alerts.length === 0) return null;
  return (
    <section aria-labelledby="alerts-heading" className="mb-6">
      <h2 id="alerts-heading" className="section-header mb-2 px-4">
        Alerts
      </h2>
      <ul className="grid gap-2 lg:grid-cols-2">
        {alerts.map((alert) => (
          <li key={alert.title}>
            <Link
              href={alert.href}
              prefetch={false}
              className={cn(
                "flex min-h-11 items-start gap-3 rounded-card border px-4 py-3 transition-colors",
                alert.tone === "danger" && "border-danger/40 bg-danger/10 hover:border-danger",
                alert.tone === "warn" && "border-warn/40 bg-warn/10 hover:border-warn",
                alert.tone === "neutral" && "border-hairline bg-surface hover:border-text-tertiary",
              )}
            >
              <alert.icon
                className={cn(
                  "mt-0.5 size-4 shrink-0",
                  alert.tone === "danger" && "text-danger",
                  alert.tone === "warn" && "text-warn",
                  alert.tone === "neutral" && "text-accent-text",
                )}
                aria-hidden
              />
              <span className="text-subhead">
                <span className="font-medium">{alert.title}</span>{" "}
                <span className="text-text-secondary">{alert.detail}</span>
                {alert.command ? <code className="data mt-1 block break-all text-footnote text-text">{alert.command}</code> : null}
              </span>
            </Link>
            {alert.guide ? (
              <Link href={guideHref(alert.guide) as Route} prefetch={false} className="inline-flex min-h-11 items-center px-4 text-footnote text-accent-text hover:underline">
                What this means, in the guide
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Next party ──────────────────────────────────────────────────────────── */

const calendarHref = (item: { date: string; key: string }) =>
  `/?dashboard=1&month=${item.date.slice(0, 7)}&open=${encodeURIComponent(item.key)}` as Route;

/**
 * The next thing on the calendar, from the same resolver as the calendar and
 * the alerts: a scheduled event, or a party that is expected and not yet
 * created — last year's, moved forward, or a slot in this term's plan.
 */
export async function NextParty({ canCreate }: { canCreate: boolean }) {
  const [{ next }, expected] = await Promise.all([loadDashboard(), loadExpected()]);
  const { today } = expected;
  const upcoming = nextExpected(expected.items, today);

  if (upcoming && upcoming.kind === "scheduled") {
    const days = daysBetween(today, upcoming.date);
    const countdown = days === 0 ? "Tonight" : days === 1 ? "Tomorrow" : `In ${days} days`;
    return (
      <ListSection header="Next party" className="mb-0">
        <Link
          href={`/events/${upcoming.eventId}` as Route}
          className="flex min-h-11 items-center gap-4 px-4 py-4 transition-colors active:bg-surface-2"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-title-2 font-semibold">{upcoming.name}</p>
            <p className="mt-0.5 text-subhead text-text-secondary">
              {[upcoming.theme, format(parseISO(upcoming.date), "EEE d MMM"), upcoming.floors === "TWO" ? "Two floors" : "One floor"]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="data text-title-3 font-semibold">{countdown}</p>
            <p className="data text-footnote text-text-secondary">{offsetLabel(-days)} today</p>
          </div>
        </Link>
      </ListSection>
    );
  }

  if (upcoming) {
    const planning = planningFor(upcoming);
    const source = upcoming.lastYear
      ? await db.query.events.findFirst({ where: eq(events.id, upcoming.lastYear.id), with: { metrics: true } })
      : null;
    const invites = source ? (await loadEventFigures(source)).invited.value : null;
    return (
      <ListSection header="Next party" className="mb-0">
        <div className="px-4 py-4">
          <p className="text-title-3 font-semibold">
            {upcoming.kind === "ghost" ? `${upcoming.name} isn't scheduled.` : `No event yet for ${upcoming.name}.`}
          </p>
          <p className="mt-0.5 text-subhead text-text-secondary">
            {[format(parseISO(upcoming.date), "EEE d MMM"), upcoming.theme, `in ${daysBetween(today, upcoming.date)} days`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-3 text-subhead">
            {upcoming.lastYear
              ? `Last year: ${upcoming.lastYear.name}, ${format(parseISO(upcoming.lastYear.date), "EEE d MMM yyyy")}${invites !== null ? `, ${invites} invites` : ""}.`
              : "From this term's plan."}{" "}
            Planning should start by {format(parseISO(planning.planningStarts), "EEE d MMM")}.
          </p>
          {planning.holidayOrder ? (
            <p className="mt-3 flex items-start gap-2 text-subhead text-warn">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              T−14 falls on {format(parseISO(planning.holidayOrder), "EEE d MMM")}: put the Grain spirit order in before the holidays.
            </p>
          ) : null}
          {planning.windowClosed ? (
            <p className="mt-3 flex items-start gap-2 text-subhead text-warn">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              Inside T−14: the bulk Grain spirit window has closed. Plan the spirit at City Liquor prices.
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {canCreate ? (
              <Button asChild>
                <Link href={createHref(upcoming) as Route}>Create event</Link>
              </Button>
            ) : null}
            <Button asChild variant="secondary">
              <Link href={calendarHref(upcoming)} scroll={false} prefetch={false}>
                On the calendar
              </Link>
            </Button>
          </div>
          {next ? (
            <p className="mt-3 text-footnote text-text-secondary">
              Then {next.name}, {format(parseISO(next.date), "EEE d MMM")}.
            </p>
          ) : null}
        </div>
      </ListSection>
    );
  }

  // Neither a plan nor history: the Annual Party Calendar, undated.
  const month = Number(today.slice(5, 7));
  const slot = expected.undated.find((candidate) => candidate.months.some((m) => m >= month)) ?? expected.undated[0] ?? null;
  return (
    <ListSection header="Next party" className="mb-0">
      <div className="px-4 py-4">
        <p className="text-subhead">
          {slot
            ? `No party on the calendar. The Annual Party Calendar's next slot is ${slot.name}, ${slot.when}.`
            : "No party on the calendar. Create the next one."}
        </p>
        {canCreate ? (
          <Button asChild className="mt-4">
            <Link href="/events/new">Create event</Link>
          </Button>
        ) : null}
      </div>
    </ListSection>
  );
}

/* ── The calendar ────────────────────────────────────────────────────────── */

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The dashboard's centrepiece, fetching only the month on screen. */
export async function CalendarCard({ month, admin, open }: { month: string | undefined; admin: boolean; open: string | null }) {
  const { today } = await loadExpected();
  const shown = month && MONTH.test(month) ? month : today.slice(0, 7);
  const data = await loadCalendarMonth(shown);
  const href = (m: string) => `/?dashboard=1&month=${m}`;
  return (
    <DashboardCalendar
      data={data}
      admin={admin}
      monthLabel={format(parseISO(`${shown}-01`), "MMMM yyyy")}
      prevHref={href(shiftMonth(shown, -1))}
      nextHref={href(shiftMonth(shown, 1))}
      todayHref={href(today.slice(0, 7))}
      openKey={open}
    />
  );
}

/** The calendar's own marks, reused by Today: a red dot overdue, a ring open. */
function StateMark({ state }: { state: DayState | null }) {
  if (state === "done") return <Check className="size-3 text-ok" strokeWidth={3} aria-hidden />;
  if (state === "open") return <span className="size-2 shrink-0 rounded-full border-[1.5px] border-text-secondary" aria-hidden />;
  if (state === "overdue") return <span className="size-2 shrink-0 rounded-full bg-danger" aria-hidden />;
  return <span className="size-2" aria-hidden />;
}

/* ── Today ───────────────────────────────────────────────────────────────── */

const SHOWN = 8;

export async function Today() {
  const [runway, { next }] = await Promise.all([loadRunwayTasks(), loadDashboard()]);
  const now = new Date();
  const events = new Set(runway.map((task) => task.event.id));

  const due = runway
    .filter((task) => task.due || task.overdue)
    .sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity),
    );
  const nextHard = runway
    .filter((task) => task.isHardDeadline && !task.done && task.dueAt && task.dueAt > now)
    .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime())[0];
  const upNext = runway.find((task) => !task.done && task.dayOffset > task.todayOffset);

  const detail = (task: RunwayTask) =>
    [task.overdue && "Overdue", events.size > 1 && task.event.name, task.owner?.name ?? "Unassigned", when(task), task.isHardDeadline && "hard deadline"]
      .filter(Boolean)
      .join(" · ");

  return (
    <ListSection
      header="Today"
      className="mb-0"
      footer={due.length > SHOWN ? `${due.length - SHOWN} more on the timeline.` : undefined}
    >
      {due.slice(0, SHOWN).map((task) => (
        <ListLinkRow
          key={task.id}
          href={tDate(task.event.id, task.dayOffset)}
          // The calendar's own marks: a red dot overdue, a ring due today.
          leading={<StateMark state={task.overdue ? "overdue" : "open"} />}
          label={task.title}
          detail={detail(task)}
        />
      ))}

      {due.length === 0 ? (
        upNext ? (
          <ListLinkRow
            href={tDate(upNext.event.id, upNext.dayOffset)}
            label="Nothing due today."
            detail={`Next: ${upNext.title}, ${offsetHeading(upNext.event.date, upNext.dayOffset)}`}
          />
        ) : (
          <ListRow
            label="Nothing due today."
            detail={
              next
                ? `${next.name}'s runway opens at T−14, ${format(resolveDate(next.date, -14), "EEE d MMM")}.`
                : "No event on the runway. Create the next one."
            }
          />
        )
      ) : null}

      {nextHard ? (
        <ListLinkRow
          href={tDate(nextHard.event.id, nextHard.dayOffset)}
          leading={<Flag className="size-4 shrink-0 text-warn" aria-hidden />}
          label={nextHard.title}
          detail={`Next hard deadline · ${houseTime(nextHard.dueAt!, "EEE h:mm a")} · ${nextHard.owner?.name ?? "Unassigned"}`}
          value={`in ${remaining(nextHard.dueAt!.getTime() - now.getTime())}`}
        />
      ) : null}
    </ListSection>
  );
}

/* ── Guest list, from T−7 ────────────────────────────────────────────────── */

export async function GuestList() {
  const { next, phase } = await loadDashboard();
  if (!next || !phase.guests) return null;

  const [figures, unpaid, forecast, active] = await Promise.all([
    loadEventFigures(next),
    loadUnpaid(next.id),
    loadPacingForecast(next),
    db.query.brothers.findMany({ where: eq(brothers.active, true), columns: { id: true, name: true } }),
  ]);

  // Invites per active brother. An inviter string that maps to no active
  // brother — an alumnus, a typo — is left out of both ends of the ranking.
  const byBrother = new Map<string, number>();
  for (const row of figures.inviters) {
    const id = figures.brotherOf.get(inviterKey(row.name));
    if (id) byBrother.set(id, (byBrother.get(id) ?? 0) + row.invites);
  }
  const ranked = active
    .map((brother) => ({ name: brother.name, invites: byBrother.get(brother.id) ?? 0 }))
    .sort((a, b) => b.invites - a.invites || a.name.localeCompare(b.name));
  const top = ranked.filter((row) => row.invites > 0).slice(0, 3);
  const none = ranked.filter((row) => row.invites === 0);
  const bottom = ranked.slice(-3).reverse();

  const ratio = figures.submittedRatio;
  const girls = ratio === null ? null : Math.round((ratio / (1 + ratio)) * 100);

  return (
    <ListSection header="Guest list" className="mb-0">
      <ListRow label="Submitted" detail={plural(figures.submissions, "submission")} value={`${figures.invited.value ?? 0}`} />
      <ListRow label="Approved" value={`${figures.approved.value ?? 0}`} />
      <ListLinkRow
        href={`/guests/unpaid?event=${next.id}` as Route}
        label="Unpaid"
        detail={plural(unpaid.submissions, "submission")}
        value={`${unpaid.guests} · ${money(unpaid.owed)}`}
      />
      <ListRow
        label="Forecast final invites"
        detail={
          !forecast.open
            ? `Forecast starts when invites open on ${format(parseISO(forecast.invitesOpen), "EEE d MMM")}.`
            : forecast.projected !== null
              ? forecast.caveat
              : forecast.soFar === 0
                ? "Forecast starts with the first submission."
                : `No projection: ${forecast.caveat}`
        }
        value={
          forecast.projected !== null
            ? `${forecast.projected}${forecast.projectedLow !== null && forecast.projectedHigh !== null ? ` (${forecast.projectedLow}–${forecast.projectedHigh})` : ""}`
            : "—"
        }
      />

      <LiveArrival event={next} className="border-t border-hairline" />

      {girls !== null ? (
        <div className="px-4 py-3">
          <div className="flex items-baseline justify-between text-body">
            <span>Girl-to-guy ratio</span>
            <span className="data text-subhead text-text-secondary">{ratio!.toFixed(2)} : 1</span>
          </div>
          <div
            className="mt-2 flex h-2 gap-0.5"
            role="img"
            aria-label={`Submissions are ${girls}% girls and ${100 - girls}% guys.`}
          >
            <div className="rounded-l-sm bg-accent-text" style={{ width: `${girls}%` }} title={`Girls ${girls}%`} />
            <div className="rounded-r-sm bg-text-tertiary" style={{ width: `${100 - girls}%` }} title={`Guys ${100 - girls}%`} />
          </div>
          <div className="data mt-1.5 flex justify-between text-caption text-text-secondary" aria-hidden>
            <span>Girls {girls}%</span>
            <span>Guys {100 - girls}%</span>
          </div>
        </div>
      ) : (
        <ListRow label="Girl-to-guy ratio" detail="No submissions yet." />
      )}

      <ListRow
        label="Top inviters"
        detail={top.length > 0 ? top.map((row) => `${row.name} ${row.invites}`).join(" · ") : "No invites yet."}
      />
      {none.length > 3 ? (
        <div className="px-4 py-3">
          <p className="text-body">{none.length} brothers with no invites yet</p>
          <p className="mt-0.5 text-footnote text-text-secondary">{none.map((row) => row.name).join(", ")}</p>
        </div>
      ) : (
        <ListRow label="Bottom inviters" detail={bottom.map((row) => `${row.name} ${row.invites}`).join(" · ")} />
      )}
    </ListSection>
  );
}

/* ── Stock and gear, from T−14 ───────────────────────────────────────────── */

export async function StockAndGear() {
  const { next, phase } = await loadDashboard();
  if (!next || !phase.stock) return null;

  const [stock, defaults, equipment, tasks, beverage] = await Promise.all([
    loadBeverageStock(),
    loadGuestDefaults(next),
    loadEquipment(),
    loadEventTasks(next.id),
    loadBeverageFacts(),
  ]);
  // The Beverage page's own figure for this event: its guest default at the
  // house servings rate, the same as the T−14 check against the next two.
  const batches = batchesFor(defaults[next.floors].value, 0, SERVINGS_PER_GUEST_DEFAULT);
  const plan = stockPlan(batches, stock.spirits, { facts: beverage.facts });
  const mixers = mixerShortfall(batches, { soda: stock.soda, punch: stock.punch });
  // pullList drops rows with no quantity, so every line here has a number.
  const rentals = pullList(equipment.items, next).toRent.filter((line) => (line.rent ?? 0) > 0);
  const damaged = equipment.inventory.filter((item) => !item.retired && (item.condition === "BROKEN" || item.condition === "LOST"));
  const reserved = tasks.some((task) => task.link === "equipment" && task.done);

  const rows: React.ReactNode[] = [];
  if (!stock.tracked) {
    rows.push(
      <ListLinkRow key="count" href={`/stock/count?event=${next.id}` as Route} label="Stock not counted" detail="Count it, or every shortfall below is a guess." />,
    );
  } else {
    if (plan.shortfallMl > 0) {
      rows.push(
        <ListLinkRow
          key="spirit"
          href={`/beverage?event=${next.id}#bulk` as Route}
          label="Spirit short"
          detail={plan.purchase ? `Buy ${plan.purchase.lines.map((line) => `${line.units} × ${line.product.name}`).join(", ")}` : undefined}
          value={`${Math.round(plan.shortfallMl).toLocaleString("en-US")} mL`}
        />,
      );
    }
    if (mixers.buy.soda + mixers.buy.punch > 0) {
      rows.push(
        <ListLinkRow
          key="mixers"
          href={`/beverage?event=${next.id}#plan` as Route}
          label="Mixers short"
          detail={[mixers.buy.soda > 0 && `${mixers.buy.soda} Soda`, mixers.buy.punch > 0 && `${mixers.buy.punch} punch`].filter(Boolean).join(", ")}
        />,
      );
    }
    if (stock.outOfSupplies.length > 0) {
      rows.push(<ListLinkRow key="supplies" href="/stock" label="Out of" detail={stock.outOfSupplies.join(", ")} />);
    }
  }
  if (stock.belowZero.length > 0) {
    rows.push(
      <ListLinkRow
        key="below-zero"
        href="/stock"
        label="Stock ledger below zero"
        detail={`${stock.belowZero.join(", ")}: counted as none here. Recount to set it right.`}
      />,
    );
  }
  if (damaged.length > 0) {
    rows.push(
      <ListLinkRow
        key="equipment-damaged"
        href={`/equipment?event=${next.id}` as Route}
        label="Equipment broken or lost"
        detail={damaged.map((item) => `${item.name}: ${item.condition === "BROKEN" ? "broken" : "lost"}`).join(", ")}
      />,
    );
  }
  if (rentals.length > 0 && !reserved) {
    rows.push(
      <ListLinkRow
        key="rentals"
        href={`/equipment?event=${next.id}` as Route}
        label="Rentals not reserved"
        detail={rentals.map((line) => `${line.rent} × ${line.name}`).join(", ")}
      />,
    );
  }

  return (
    <ListSection header="Stock and gear" className="mb-0">
      {rows.length > 0 ? rows : (
        <ListRow
          label="Everything covered."
          leading={<CircleCheck className="size-4 shrink-0 text-ok" aria-hidden />}
          detail={`Stock against ${plural(batches, "batch")}, the pull list against ${next.floors === "TWO" ? "two floors" : "one floor"}.`}
        />
      )}
    </ListSection>
  );
}

/* ── Roster, from T−2 ────────────────────────────────────────────────────── */

export async function RosterFill() {
  const { next, phase } = await loadDashboard();
  if (!next || !phase.roster) return null;
  const check = validateRoster(await loadRoster(next.id));
  // Grouped by post: "Shift 1 empty · Shift 2 1 of 2", not a row per cell.
  const cells = [
    ...check.empty.map((cell) => ({ ...cell, text: `${cell.shift} empty` })),
    ...check.understaffed.map((cell) => ({ ...cell, text: `${cell.shift} ${cell.have} of ${cell.need}` })),
  ];
  const unfilled = [...new Set(cells.map((cell) => cell.post))].map((post) => ({
    post,
    shifts: cells.filter((cell) => cell.post === post).map((cell) => cell.text).join(" · "),
  }));

  return (
    <ListSection header="Roster" className="mb-0" footer={unfilled.length > SHOWN ? `${unfilled.length - SHOWN} more posts in the builder.` : undefined}>
      <ListLinkRow
        href={`/roster?event=${next.id}` as Route}
        label={check.required === 0 ? "No posts on this event." : `${check.percent}% filled`}
        detail={check.required === 0 ? undefined : `${check.filled} of ${check.required} places`}
      />
      {unfilled.slice(0, SHOWN).map((row) => (
        <ListRow key={row.post} label={row.post} detail={row.shifts} />
      ))}
    </ListSection>
  );
}

/* ── The night ───────────────────────────────────────────────────────────── */

export async function Night() {
  const { next, phase } = await loadDashboard();
  if (!next || !phase.night) return null;
  const [preDoors, runway] = await Promise.all([loadPreDoors(next.id), loadRunwayTasks()]);
  const now = new Date();
  const sheet = runway
    .filter((task) => task.event.id === next.id && task.dayOffset === 0 && task.dueAt && !task.done)
    .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime());
  const upcoming = sheet.find((task) => task.dueAt! >= now) ?? sheet[0];

  return (
    <ListSection header="Tonight" className="mb-0">
      <Link
        href={`/doors?event=${next.id}` as Route}
        className={cn(
          "flex min-h-11 items-center gap-3 px-4 py-4 transition-colors",
          preDoors.ready ? "bg-ok/10" : "bg-danger/10",
        )}
      >
        {preDoors.ready ? (
          <CircleCheck className="size-6 shrink-0 text-ok" aria-hidden />
        ) : (
          <CircleAlert className="size-6 shrink-0 text-danger" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold">{preDoors.ready ? "Ready for doors." : "Not ready for doors."}</span>
          <span className="data block text-subhead text-text-secondary">
            {preDoors.done} of {preDoors.total} pre-doors checks done
          </span>
        </span>
      </Link>
      {upcoming ? (
        <ListLinkRow
          href={tDate(next.id, 0)}
          label={`Next on the run sheet: ${upcoming.title}`}
          detail={upcoming.owner?.name ?? "Unassigned"}
          value={houseTime(upcoming.dueAt!, "h:mm a")}
        />
      ) : (
        <ListLinkRow href={tDate(next.id, 0)} label="Run sheet clear." detail="Every timed item tonight is done." />
      )}
    </ListSection>
  );
}

/* ── After the event ─────────────────────────────────────────────────────── */

export async function AfterEvent() {
  const { recent } = await loadDashboard();
  if (!recent) return null;
  const [counted, unimported] = await Promise.all([leftoverCounted(recent.id), loadUnimported()]);
  const imported = !unimported.some((event) => event.id === recent.id);
  if (counted && imported) return null;

  const done = <Check className="size-4 shrink-0 text-ok" strokeWidth={3} aria-hidden />;
  return (
    <ListSection header={`After ${recent.name}`} className="mb-0">
      {counted ? (
        <ListRow label="Leftover stock counted" leading={done} />
      ) : (
        <ListLinkRow
          href={`/stock/count?event=${recent.id}` as Route}
          label="Count leftover stock"
          detail="T+1. What is left is the next party's stock."
        />
      )}
      {imported ? (
        <ListRow label="Results imported" leading={done} />
      ) : (
        <ListLinkRow
          href={`/events/${recent.id}` as Route}
          label="Import results"
          detail="The guest list export. The forecast and beverage defaults learn from it."
        />
      )}
    </ListSection>
  );
}

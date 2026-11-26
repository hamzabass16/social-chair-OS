"use client";

import { format, parseISO } from "date-fns";
import { Check, ChevronLeft, ChevronRight, Flag, Pencil, Plus, TriangleAlert } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { setTaskDone } from "@/app/(app)/timeline/actions";
import { TaskEditorForm } from "@/components/app/task-editor";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { daysBetween, dayState, layoutWeek, type DayState, type Kind } from "@/lib/calendar";
import type { CalendarItem, CalendarMonth } from "@/lib/calendar-data";
import { formatTimeOfDay, offsetLabel, offsetSlug } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

/*
 * The dashboard's centrepiece: every party, past, scheduled, planned and not
 * yet scheduled, on one calendar that looks and behaves like Google Calendar.
 *
 * A party has around seventy-five tasks, so they are never chips. Each runway
 * is one multi-day band, T−14 (T−7 for a darty) to T+1; the event day is a
 * chip, a day's hard deadlines are one chip, and each runway day carries a dot
 * for its state and a count. Everything else is one tap away, in a popup.
 */

type Popup = { kind: "item"; key: string } | { kind: "day"; date: string } | null;

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const KIND_LABEL: Record<Kind, string> = {
  past: "Past",
  scheduled: "Scheduled",
  planned: "Planned, no event yet",
  ghost: "Needs scheduling",
};

const day = (iso: string, pattern = "EEE d MMM") => format(parseISO(iso), pattern);

/** Accent only for scheduled; a dashed outline for anything expected but not yet created. */
const CHIP: Record<Kind, string> = {
  scheduled: "bg-accent text-white",
  past: "bg-surface-2 text-text-secondary",
  planned: "border border-dashed border-text-tertiary text-text-secondary",
  ghost: "border border-dashed border-warn text-warn",
};
const BAND: Record<Kind, string> = {
  scheduled: "bg-accent/30 border border-accent/70",
  past: "bg-surface-2 border border-hairline",
  planned: "border border-dashed border-text-tertiary",
  ghost: "border border-dashed border-warn/80 bg-warn/5",
};

const SEVERITY: Record<DayState, number> = { done: 0, open: 1, overdue: 2 };

type DayInfo = {
  runways: { item: CalendarItem; offset: number }[];
  tasks: { item: CalendarItem; task: CalendarItem["tasks"][number] }[];
  state: DayState | null;
  count: number;
  reference: number;
  hard: { item: CalendarItem; task: CalendarItem["tasks"][number] }[];
  events: CalendarItem[];
};

function dayInfo(items: CalendarItem[], date: string, today: string): DayInfo {
  const runways = items
    .filter((item) => item.band.start <= date && item.band.end >= date)
    .map((item) => ({ item, offset: daysBetween(item.date, date) }));
  const tasks = runways.flatMap(({ item, offset }) =>
    item.tasks.filter((task) => task.dayOffset === offset).map((task) => ({ item, task })),
  );
  const states = runways
    .map(({ item, offset }) => dayState(item.tasks.filter((task) => task.dayOffset === offset), date, today))
    .filter((state): state is DayState => state !== null);
  return {
    runways,
    tasks,
    state: states.length ? states.reduce((a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a)) : null,
    count: tasks.length,
    reference: runways.reduce((sum, { item, offset }) => sum + (item.reference?.[offset]?.count ?? 0), 0),
    hard: tasks.filter(({ task }) => task.isHardDeadline),
    events: items.filter((item) => item.date === date),
  };
}

function StateDot({ state }: { state: DayState | null }) {
  if (state === "done") return <Check className="size-3 shrink-0 text-ok" strokeWidth={3} aria-hidden />;
  if (state === "open") return <span className="size-2 shrink-0 rounded-full border-[1.5px] border-text-secondary" aria-hidden />;
  if (state === "overdue") return <span className="size-2 shrink-0 rounded-full bg-danger" aria-hidden />;
  return null;
}

export function DashboardCalendar({
  data,
  admin,
  monthLabel,
  prevHref,
  nextHref,
  todayHref,
  openKey,
}: {
  data: CalendarMonth;
  admin: boolean;
  monthLabel: string;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  openKey: string | null;
}) {
  const { weeks, today, items, month } = data;
  // Null: the breakpoint decides — schedule on a phone, month on a laptop.
  const [view, setView] = React.useState<"month" | "schedule" | null>(null);
  const [popup, setPopup] = React.useState<Popup>(openKey ? { kind: "item", key: openKey } : null);
  const inMonth = (date: string) => date.slice(0, 7) === month;
  const all = weeks.flat();
  const fallback = all.includes(today) ? today : all.find(inMonth)!;
  const [chosen, setFocused] = React.useState(fallback);
  // A new month from the server: a day it does not show falls back into it.
  const focused = all.includes(chosen) ? chosen : fallback;
  const cells = React.useRef(new Map<string, HTMLButtonElement>());
  const info = React.useMemo(
    () => new Map(weeks.flat().map((date) => [date, dayInfo(items, date, today)])),
    [weeks, items, today],
  );
  const bands = React.useMemo(() => items.map((item) => ({ ...item.band })), [items]);

  function move(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = all[all.indexOf(focused) + step];
    if (!next) return;
    setFocused(next);
    cells.current.get(next)?.focus();
  }

  const selected = popup?.kind === "item" ? items.find((item) => item.key === popup.key) : null;

  return (
    <section aria-labelledby="calendar-heading">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
        <h2 id="calendar-heading" className="text-title-3 font-semibold">
          {monthLabel}
        </h2>
        <div className="flex items-center">
          <Link
            href={prevHref as Route}
            scroll={false}
            prefetch={false}
            aria-label="Previous month"
            className="grid size-11 place-items-center rounded-md text-text-secondary hover:bg-surface-2 hover:text-text"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
          <Link
            href={nextHref as Route}
            scroll={false}
            prefetch={false}
            aria-label="Next month"
            className="grid size-11 place-items-center rounded-md text-text-secondary hover:bg-surface-2 hover:text-text"
          >
            <ChevronRight className="size-5" aria-hidden />
          </Link>
          <Link
            href={todayHref as Route}
            scroll={false}
            prefetch={false}
            className="ml-1 inline-flex h-11 items-center rounded-md border border-hairline px-3 text-subhead hover:bg-surface-2"
          >
            Today
          </Link>
        </div>
        {/* Until a view is chosen, each breakpoint shows its own default — and says so. */}
        {(view ? [view] : (["schedule", "month"] as const)).map((shown, index) => (
          <div key={shown} className={cn("ml-auto w-48", !view && (index === 0 ? "lg:hidden" : "hidden lg:block"))}>
            <Segmented
              label="Calendar view"
              value={shown}
              onChange={(next) => setView(next)}
              options={[
                { value: "month", label: "Month" },
                { value: "schedule", label: "Schedule" },
              ]}
            />
          </div>
        ))}
      </div>

      {/* ── Month ── */}
      <div className={cn(view === "schedule" ? "hidden" : view === "month" ? "block" : "hidden lg:block")}>
        <div
          role="grid"
          aria-label={`${monthLabel}. Arrow keys move between days; Enter opens a day.`}
          onKeyDown={move}
          className="overflow-hidden rounded-card border border-hairline bg-surface"
        >
          <div role="row" className="grid grid-cols-7 border-b border-hairline">
            {WEEKDAYS.map((name) => (
              <div key={name} role="columnheader" aria-label={name} className="py-2 text-center text-caption text-text-tertiary">
                {name.slice(0, 3)}
              </div>
            ))}
          </div>
          {weeks.map((week) => {
            const placed = layoutWeek(week, bands);
            const lanes = placed.reduce((max, p) => Math.max(max, p.lane + 1), 0);
            return (
              <div
                key={week[0]}
                role="row"
                className="relative grid grid-cols-7 border-b border-hairline last:border-b-0"
                style={{ "--lanes": lanes } as React.CSSProperties}
              >
                {week.map((date) => {
                  const d = info.get(date)!;
                  const label = [
                    day(date, "EEEE d MMMM"),
                    date === today && "today",
                    ...d.events.map((item) => `${item.name}, ${KIND_LABEL[item.kind].toLowerCase()}`),
                    ...d.runways.map(({ item, offset }) => `${offsetLabel(offset)} for ${item.name}`),
                    d.count ? `${d.count} task${d.count === 1 ? "" : "s"}` : "",
                    d.state,
                    d.hard.length ? `${d.hard.length} hard deadline${d.hard.length === 1 ? "" : "s"}` : "",
                  ]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <div
                      key={date}
                      role="gridcell"
                      className={cn(
                        "relative min-h-16 border-r border-hairline last:border-r-0 sm:min-h-[calc(76px+var(--lanes)*20px)]",
                        !inMonth(date) && "bg-bg/40",
                      )}
                    >
                      <button
                        ref={(node) => {
                          if (node) cells.current.set(date, node);
                        }}
                        type="button"
                        tabIndex={date === focused ? 0 : -1}
                        aria-label={label}
                        aria-current={date === today ? "date" : undefined}
                        onFocus={() => setFocused(date)}
                        onClick={() => setPopup({ kind: "day", date })}
                        className="absolute inset-0 outline-none hover:bg-surface-2/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-text"
                      />
                      <div className="pointer-events-none relative flex h-full flex-col px-1 pt-1 pb-1">
                        <span
                          className={cn(
                            "data grid size-6 place-items-center self-start rounded-full text-footnote",
                            date === today ? "bg-text font-semibold text-bg" : inMonth(date) ? "text-text" : "text-text-secondary",
                          )}
                        >
                          {Number(date.slice(8))}
                        </span>
                        <div className="mt-[calc(var(--lanes)*6px)] hidden flex-col gap-0.5 sm:mt-[calc(var(--lanes)*20px)] sm:flex">
                          {d.events.map((item) => (
                            <button
                              key={item.key}
                              type="button"
                              tabIndex={-1}
                              onClick={() => setPopup({ kind: "item", key: item.key })}
                              className={cn("pointer-events-auto relative z-20 truncate rounded px-1.5 py-0.5 text-left text-caption font-medium", CHIP[item.kind])}
                            >
                              {item.name}
                            </button>
                          ))}
                          {d.hard.length ? (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => setPopup({ kind: "day", date })}
                              className="pointer-events-auto relative z-20 flex items-center gap-1 truncate rounded bg-warn/10 px-1.5 py-0.5 text-left text-caption text-warn"
                            >
                              <Flag className="size-3 shrink-0" aria-hidden />
                              <span className="truncate">{d.hard.length === 1 ? d.hard[0].task.title : `${d.hard.length} hard deadlines`}</span>
                            </button>
                          ) : null}
                        </div>
                        {d.count || d.reference ? (
                          <span className="mt-auto flex items-center gap-1 self-end text-caption text-text-tertiary">
                            <StateDot state={d.state} />
                            <span className="data">{d.count || d.reference}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {placed.map((p) => {
                  const item = items.find((candidate) => candidate.key === p.key)!;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      tabIndex={-1}
                      aria-hidden
                      onClick={() => setPopup({ kind: "item", key: p.key })}
                      className={cn(
                        "absolute z-10 h-1.5 overflow-hidden text-left text-caption leading-[18px] sm:h-[18px] sm:px-1.5",
                        "top-[calc(30px+var(--lane)*8px)] sm:top-[calc(32px+var(--lane)*20px)]",
                        BAND[p.kind],
                        p.opensHere ? "rounded-l" : "border-l-0",
                        p.closesHere ? "rounded-r" : "border-r-0",
                      )}
                      style={
                        {
                          "--lane": p.lane,
                          left: `calc(${p.col} * 100% / 7 + ${p.opensHere ? 2 : 0}px)`,
                          width: `calc(${p.span} * 100% / 7 - ${(p.opensHere ? 2 : 0) + (p.closesHere ? 2 : 0)}px)`,
                        } as React.CSSProperties
                      }
                    >
                      <span className={cn("hidden truncate sm:block", item.kind === "scheduled" ? "text-text" : "text-text-secondary")}>
                        {p.opensHere || p.col === 0 ? `${item.name}${item.reference ? " · reference runway" : ""}` : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        <Legend />
      </div>

      {/* ── Schedule ── */}
      <div className={cn(view === "schedule" ? "block" : view === "month" ? "hidden" : "lg:hidden")}>
        <Schedule data={data} info={info} open={setPopup} />
      </div>

      {selected ? (
        <ItemPopup item={selected} today={today} admin={admin} onClose={() => setPopup(null)} />
      ) : null}
      {popup?.kind === "day" ? (
        <DayPopup
          date={popup.date}
          info={info.get(popup.date)!}
          today={today}
          admin={admin}
          roster={data.roster}
          onOpenItem={(key) => setPopup({ kind: "item", key })}
          onClose={() => setPopup(null)}
        />
      ) : null}
    </section>
  );
}

function Legend() {
  const swatch = "inline-block h-3 w-5 rounded-sm";
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-caption text-text-secondary" aria-label="Key">
      <li className="flex items-center gap-1.5"><span className={cn(swatch, "bg-accent")} aria-hidden /> Scheduled</li>
      <li className="flex items-center gap-1.5"><span className={cn(swatch, "bg-surface-2 border border-hairline")} aria-hidden /> Past</li>
      <li className="flex items-center gap-1.5"><span className={cn(swatch, "border border-dashed border-text-tertiary")} aria-hidden /> Planned</li>
      <li className="flex items-center gap-1.5"><span className={cn(swatch, "border border-dashed border-warn")} aria-hidden /> Needs scheduling</li>
      <li className="flex items-center gap-1.5"><Check className="size-3 text-ok" strokeWidth={3} aria-hidden /> Done</li>
      <li className="flex items-center gap-1.5"><span className="size-2 rounded-full border-[1.5px] border-text-secondary" aria-hidden /> Open</li>
      <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-danger" aria-hidden /> Overdue</li>
      <li className="flex items-center gap-1.5"><Flag className="size-3 text-warn" aria-hidden /> Hard deadline</li>
    </ul>
  );
}

/* ── Schedule: the agenda ────────────────────────────────────────────────── */

function Schedule({
  data,
  info,
  open,
}: {
  data: CalendarMonth;
  info: Map<string, DayInfo>;
  open: (popup: Popup) => void;
}) {
  const { weeks, month, today } = data;
  const days = weeks
    .flat()
    .filter((date) => date.slice(0, 7) === month)
    .map((date) => ({ date, d: info.get(date)! }))
    .filter(({ d, date }) => d.events.length || d.hard.length || d.runways.some(({ offset, item }) => offset === item.runwayFrom) || (d.state && d.state !== "done") || date === today);

  if (days.every(({ d }) => !d.events.length && !d.runways.length)) {
    return <p className="rounded-card bg-surface px-4 py-6 text-subhead text-text-secondary">Nothing on the calendar this month.</p>;
  }
  return (
    <ol className="overflow-hidden rounded-card bg-surface">
      {days.map(({ date, d }) => (
        <li key={date} className="flex gap-3 border-b border-hairline px-4 py-3 last:border-b-0">
          <div className={cn("data w-12 shrink-0 pt-1 text-footnote", date === today ? "font-semibold text-text" : "text-text-secondary")}>
            {day(date, "EEE")}
            <span className="block text-title-3">{Number(date.slice(8))}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {d.events.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => open({ kind: "item", key: item.key })}
                className={cn("flex min-h-11 items-center justify-between gap-2 rounded-md px-3 text-left text-subhead font-medium", CHIP[item.kind])}
              >
                <span className="truncate">{item.name}</span>
                <span className="shrink-0 text-caption font-normal opacity-80">{KIND_LABEL[item.kind]}</span>
              </button>
            ))}
            {d.runways
              .filter(({ offset, item }) => offset === item.runwayFrom)
              .map(({ item }) => (
                <button
                  key={`${item.key}:opens`}
                  type="button"
                  onClick={() => open({ kind: "item", key: item.key })}
                  className={cn("flex min-h-11 items-center rounded-md px-3 text-left text-subhead", BAND[item.kind])}
                >
                  {item.name}: runway opens, {offsetLabel(item.runwayFrom)}
                </button>
              ))}
            {d.hard.length || (d.state && d.state !== "done") ? (
              <button
                type="button"
                onClick={() => open({ kind: "day", date })}
                className="flex min-h-11 items-center gap-2 rounded-md px-3 text-left text-subhead text-text-secondary hover:bg-surface-2"
              >
                <StateDot state={d.state} />
                {d.count} task{d.count === 1 ? "" : "s"}
                {d.hard.length ? (
                  <span className="flex items-center gap-1 text-warn">
                    <Flag className="size-3" aria-hidden /> {d.hard.length} hard
                  </span>
                ) : null}
              </button>
            ) : null}
            {date === today && !d.events.length && !d.count ? (
              <p className="py-2 text-subhead text-text-tertiary">Today. Nothing due.</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ── Popups ──────────────────────────────────────────────────────────────── */

function when(date: string, today: string) {
  const days = daysBetween(today, date);
  if (days === 0) return "today";
  return days > 0 ? `in ${days} day${days === 1 ? "" : "s"}` : `${-days} day${days === -1 ? "" : "s"} ago`;
}

function Figure({ label, cell, money }: { label: string; cell: { value: number | null; flagged: boolean }; money?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-subhead text-text-secondary">{label}</dt>
      <dd className="data flex items-center gap-1.5 text-subhead">
        {cell.flagged ? <TriangleAlert className="size-3.5 text-warn" aria-label="Flagged" /> : null}
        {cell.value === null ? "—" : money ? `$${Math.round(cell.value).toLocaleString("en-CA")}` : cell.value.toLocaleString("en-CA")}
      </dd>
    </div>
  );
}

function ItemPopup({ item, today, admin, onClose }: { item: CalendarItem; today: string; admin: boolean; onClose: () => void }) {
  const expected = item.kind === "ghost" || item.kind === "planned";
  const links = item.eventId
    ? [
        { href: `/events/${item.eventId}`, label: "Event" },
        { href: `/timeline?event=${item.eventId}`, label: "Timeline" },
        { href: `/roster?event=${item.eventId}`, label: "Roster" },
        { href: `/analytics?event=${item.eventId}`, label: "Analytics" },
        { href: `/guests?event=${item.eventId}`, label: "Guests" },
      ]
    : [];
  return (
    <Sheet
      open
      desktop="dialog"
      onOpenChange={(open) => (open ? null : onClose())}
      title={item.name}
      description={`${KIND_LABEL[item.kind]} · ${item.type === "DARTY" ? "Darty" : "Party"}`}
      footer={
        expected && admin && item.createHref ? (
          <Button asChild className="w-full">
            <Link href={item.createHref as Route}>
              <Plus className="size-4" aria-hidden /> Create event
            </Link>
          </Button>
        ) : undefined
      }
    >
      <p className="text-subhead">
        {[item.theme, day(item.date, "EEEE d MMMM yyyy"), item.floors === "TWO" ? "Two floors" : "One floor", item.status?.toLowerCase()]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p className="mt-1 text-footnote text-text-secondary">{when(item.date, today)}</p>

      {item.kind === "ghost" && item.lastYear ? (
        <p className="mt-4 text-subhead">
          Last year: {item.lastYear.name}, {day(item.lastYear.date, "EEE d MMM yyyy")}
          {item.lastYearFigures?.invited.value != null ? `, ${item.lastYearFigures.invited.value} invites` : ""}. Nothing is
          scheduled within two weeks of {day(item.date, "EEE d MMM yyyy")}.
        </p>
      ) : null}
      {item.kind === "planned" ? (
        <p className="mt-4 text-subhead">
          From this term&apos;s plan. Nothing is scheduled within two weeks of {day(item.date, "EEE d MMM yyyy")}.
        </p>
      ) : null}

      {item.planning ? (
        <dl className="mt-4 divide-y divide-hairline rounded-card border border-hairline px-3">
          <div className="flex justify-between gap-3 py-2">
            <dt className="text-subhead text-text-secondary">Planning starts</dt>
            <dd className="data text-subhead">
              {offsetLabel(item.runwayFrom)} · {day(item.planning.planningStarts)}
            </dd>
          </div>
          {item.type === "PARTY" ? (
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-subhead text-text-secondary">Grain spirit case</dt>
              <dd className={cn("text-subhead", item.planning.windowClosed ? "text-warn" : "text-text")}>
                {item.planning.windowClosed ? "Window closed — City Liquor only" : "Still possible"}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {item.planning?.holidayOrder ? (
        <p className="mt-3 flex items-start gap-2 text-subhead text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          T−14 falls on {day(item.planning.holidayOrder, "EEE d MMM")}, over the holidays. Put the Grain spirit order in before
          the break: delivery takes two weeks and slows over it.
        </p>
      ) : null}

      {item.figures ? (
        <>
          <dl className="mt-4 divide-y divide-hairline rounded-card border border-hairline px-3">
            <Figure label="Invites" cell={item.figures.invited} />
            <Figure label="Approved" cell={item.figures.approved} />
            <Figure label="Approved revenue" cell={item.figures.revenue} money />
          </dl>
          {item.figures.note ? <p className="mt-2 text-footnote text-text-secondary">{item.figures.note}</p> : null}
        </>
      ) : null}
      {item.reference ? (
        <p className="mt-3 text-footnote text-text-secondary">
          Imported history carries no tasks. The runway drawn is the template&apos;s, for reference.
        </p>
      ) : null}

      {links.length ? (
        <nav aria-label={`${item.name} pages`} className="mt-4 flex flex-wrap gap-2">
          {links.map((link) => (
            <Link
              key={link.label}
              href={link.href as Route}
              prefetch={false}
              className="inline-flex h-11 items-center rounded-md border border-hairline px-3 text-subhead text-accent-text hover:bg-surface-2"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </Sheet>
  );
}

function DayPopup({
  date,
  info,
  today,
  admin,
  roster,
  onOpenItem,
  onClose,
}: {
  date: string;
  info: DayInfo;
  today: string;
  admin: boolean;
  roster: { id: string; name: string }[];
  onOpenItem: (key: string) => void;
  onClose: () => void;
}) {
  const tick = useAction();
  // Editing swaps the list for the form in the same sheet: one sheet on a phone, never two.
  const [editing, setEditing] = React.useState<{ eventId: string; offset: number; task: CalendarItem["tasks"][number] | null } | null>(null);
  const addable = info.runways.filter(({ item }) => admin && item.editable && item.eventId);
  const offsets = info.runways.map(({ item, offset }) => `${offsetLabel(offset)} for ${item.name}`).join(" · ");
  const ordered = [...info.tasks].sort(
    (a, b) =>
      Number(b.task.isHardDeadline) - Number(a.task.isHardDeadline) ||
      (a.task.dueAt ?? "").localeCompare(b.task.dueAt ?? ""),
  );
  return (
    <Sheet
      open
      desktop="dialog"
      onOpenChange={(open) => (open ? null : onClose())}
      title={day(date, "EEEE d MMMM")}
      description={offsets || (date === today ? "Today" : "Outside any runway")}
    >
      {info.events.length || info.runways.length ? (
        <div className="mb-4 flex flex-col gap-1.5">
          {info.events.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onOpenItem(item.key)}
              className={cn("flex min-h-11 items-center justify-between rounded-md px-3 text-left text-subhead font-medium", CHIP[item.kind])}
            >
              {item.name}
              <span className="text-caption font-normal opacity-80">{KIND_LABEL[item.kind]}</span>
            </button>
          ))}
          {/* The runways crossing this day, so a keyboard reaches each one's details too. */}
          {info.runways
            .filter(({ item }) => item.date !== date)
            .map(({ item, offset }) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onOpenItem(item.key)}
                className={cn("flex min-h-11 items-center justify-between rounded-md px-3 text-left text-subhead", BAND[item.kind])}
              >
                {item.name}
                <span className="data text-caption opacity-80">
                  {offsetLabel(offset)} · {KIND_LABEL[item.kind]}
                </span>
              </button>
            ))}
        </div>
      ) : null}

      {editing ? (
        <div className="-mx-4">
          <TaskEditorForm
            key={editing.task?.id ?? `new-${editing.eventId}`}
            eventId={editing.eventId}
            task={editing.task ? { ...editing.task } : null}
            defaultOffset={editing.offset}
            roster={roster}
            onDone={() => setEditing(null)}
          />
          <button type="button" onClick={() => setEditing(null)} className="mx-4 min-h-11 text-subhead text-text-secondary hover:text-text">
            Back to the day
          </button>
        </div>
      ) : ordered.length ? (
        <ul className="divide-y divide-hairline">
          {ordered.map(({ item, task }) => {
            const state = task.done ? "done" : date < today ? "overdue" : "open";
            const canTick = admin && item.editable;
            return (
              <li key={task.id} className="flex items-center gap-3 py-2">
                {canTick ? (
                  <button
                    type="button"
                    aria-pressed={task.done}
                    aria-label={`${task.done ? "Mark not done" : "Mark done"}: ${task.title}`}
                    disabled={tick.pending}
                    onClick={() => tick.run(() => setTaskDone(task.id, !task.done))}
                    className={cn(
                      "grid size-11 shrink-0 place-items-center rounded-md border",
                      task.done ? "border-ok/50 bg-ok/15 text-ok" : "border-hairline text-transparent hover:border-text-tertiary",
                    )}
                  >
                    <Check className="size-4" strokeWidth={3} aria-hidden />
                  </button>
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center">
                    <StateDot state={state} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className={cn("text-subhead", task.done && "text-text-secondary line-through")}>
                    {task.isHardDeadline ? <Flag className="mr-1 inline size-3 text-warn" aria-label="Hard deadline" /> : null}
                    {task.title}
                  </p>
                  <p className="text-caption text-text-secondary">
                    {[item.name, task.owner ?? "Unassigned", formatTimeOfDay(task.timeOfDay), state].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {canTick && item.eventId ? (
                  <button
                    type="button"
                    aria-label={`Edit ${task.title}`}
                    onClick={() => setEditing({ eventId: item.eventId!, offset: task.dayOffset, task })}
                    className="grid size-11 shrink-0 place-items-center rounded-md text-text-tertiary hover:text-text"
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : info.reference ? (
        <p className="text-subhead text-text-secondary">
          Reference runway from the template: {info.reference} task{info.reference === 1 ? "" : "s"} on this day. Imported history
          carries no tasks.
        </p>
      ) : !info.events.length ? (
        <p className="text-subhead text-text-secondary">Nothing on this day.</p>
      ) : null}
      {tick.error ? <p className="mt-2 text-footnote text-danger">{tick.error}</p> : null}

      {!editing && addable.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {addable.map(({ item, offset }) => (
            <Button key={item.key} variant="secondary" size="sm" className="min-h-11" onClick={() => setEditing({ eventId: item.eventId!, offset, task: null })}>
              <Plus className="size-4" aria-hidden /> Add a task{addable.length > 1 ? ` to ${item.name}` : ""}
            </Button>
          ))}
        </div>
      ) : null}

      {info.runways.filter(({ item }) => item.eventId).length ? (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="T-date pages">
          {info.runways
            .filter(({ item }) => item.eventId)
            .map(({ item, offset }) => (
              <Link
                key={item.key}
                href={`/timeline/${offsetSlug(offset)}?event=${item.eventId}` as Route}
                prefetch={false}
                className="inline-flex h-11 items-center rounded-md border border-hairline px-3 text-subhead text-accent-text hover:bg-surface-2"
              >
                {item.name} · {offsetLabel(offset)} page
              </Link>
            ))}
        </nav>
      ) : null}
    </Sheet>
  );
}

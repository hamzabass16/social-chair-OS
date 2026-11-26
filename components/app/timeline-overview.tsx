import { format } from "date-fns";
import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/ui/status";
import { houseDaysUntil, offsetLabel, offsetSlug, resolveDate } from "@/lib/timeline";
import { cn } from "@/lib/utils";

type TaskSummary = {
  id: string;
  dayOffset: number;
  done: boolean;
  isHardDeadline: boolean;
  isProvisional: boolean;
};

/** Progress across every T-date. The per-date pages are where work happens. */
export function TimelineOverview({
  eventDate,
  tasks,
}: {
  eventDate: string;
  tasks: TaskSummary[];
}) {
  const offsets = [...new Set(tasks.map((task) => task.dayOffset))].sort(
    (a, b) => a - b,
  );
  // Counted in house days, not the viewer's or the server's.
  const eventDaysAway = houseDaysUntil(eventDate);

  const done = tasks.filter((task) => task.done).length;
  const percent =
    tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100);

  return (
    <>
      <section className="mb-8 rounded-card bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <span className="section-header">Progress</span>
          <span className="data text-subhead">
            {done}/{tasks.length} · {percent}%
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-ok transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      </section>

      <div className="space-y-2">
        {offsets.map((offset) => {
          const forOffset = tasks.filter((task) => task.dayOffset === offset);
          const offsetDone = forOffset.filter((task) => task.done).length;
          const complete = offsetDone === forOffset.length;
          const hardDeadline = forOffset.some((task) => task.isHardDeadline);
          const date = resolveDate(eventDate, offset);
          const daysAway = eventDaysAway + offset;
          const overdue = daysAway < 0 && !complete;

          return (
            <Link
              key={offset}
              href={`/timeline/${offsetSlug(offset)}` as Route}
              className={cn(
                "flex items-center gap-4 rounded-card border bg-surface px-4 py-3 transition-colors",
                "hover:border-text-tertiary",
                overdue ? "border-danger/40" : "border-hairline",
              )}
            >
              <span
                className={cn(
                  "data w-14 shrink-0 text-body font-medium",
                  complete ? "text-ok" : overdue ? "text-danger" : "text-text",
                )}
              >
                {offsetLabel(offset)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-subhead">
                  {format(date, "EEEE d MMMM")}
                </span>
                <span className="data block text-caption text-text-secondary">
                  {offsetDone}/{forOffset.length} complete
                </span>
              </span>
              {hardDeadline ? (
                <StatusPill tone={complete ? "ok" : "danger"}>
                  Hard deadline
                </StatusPill>
              ) : complete ? (
                <StatusPill tone="ok">Done</StatusPill>
              ) : overdue ? (
                <StatusPill tone="danger">Overdue</StatusPill>
              ) : null}
              <ChevronRight
                className="size-4 shrink-0 text-text-tertiary"
                aria-hidden
              />
            </Link>
          );
        })}
      </div>
    </>
  );
}

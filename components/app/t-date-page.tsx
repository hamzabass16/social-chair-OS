"use client";

import {
  Megaphone,
  Pencil,
  Plus,
  ArrowLeft,
  ArrowRight,
  Beaker,
  Check,
  DoorOpen,
  KeyRound,
  Map,
  Package,
  UserRound,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { setTaskDone, setTaskOwner } from "@/app/(app)/timeline/actions";
import { LogPostSheet } from "@/components/app/post-log";
import { TaskEditorSheet } from "@/components/app/task-editor";
import { Button } from "@/components/ui/button";
import { ListButtonRow, ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { StatusPill } from "@/components/ui/status";
import { formatTimeOfDay, offsetLabel, offsetSlug } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type TaskView = {
  id: string;
  title: string;
  detail: string | null;
  timeOfDay: string | null;
  done: boolean;
  isHardDeadline: boolean;
  isProvisional: boolean;
  ownerId: string | null;
  ownerName: string | null;
  link: string | null;
  /** Publishing something: ticking it offers to log the post. */
  isPost: boolean;
};

/**
 * Where a linked task's work happens, pre-scoped to this event. A link the app
 * does not know renders nothing rather than a dead button.
 */
function taskHref(link: string | null, eventId: string): { href: Route; label: string; external?: boolean } | null {
  if (link === "beverage-bulk") return { href: `/beverage?event=${eventId}#bulk` as Route, label: "Check stock against the next two events" };
  if (link === "beverage-plan") return { href: `/beverage?event=${eventId}#plan` as Route, label: "Open the beverage plan" };
  if (link === "stock-count") return { href: `/stock/count?event=${eventId}` as Route, label: "Count leftover stock" };
  // "equipment-doc" is the retired Drive doc's link, kept by events created before it went: equipment is updated in the app now.
  if (link === "equipment" || link === "equipment-doc") return { href: `/equipment?event=${eventId}` as Route, label: "Open Equipment" };
  return null;
}

/**
 * Reference each date needs, from the Manual: T−14 is the spirit order
 * deadline, T−2 commits the equipment, T−0 runs the house.
 */
const REFERENCE: Record<
  number,
  { href: Route; label: string; icon: typeof Beaker }[]
> = {
  [-14]: [
    {
      href: "/reference/beverage" as Route,
      label: "Beverage spec",
      icon: Beaker,
    },
    // The decoration check: what the house already has, before ordering more.
    { href: "/equipment", label: "Equipment and decorations", icon: Package },
  ],
  [-2]: [{ href: "/equipment", label: "Equipment pull list and the rental shop list", icon: Package }],
  [0]: [
    // The 7:30 to 9:40 PM checks, in run-sheet order. Where the chair already is.
    { href: "/doors", label: "Pre-doors checklist", icon: DoorOpen },
    // The AP password is drawn from The Greens at the 6:00 PM lock.
    {
      href: "/reference/greens" as Route,
      label: "The Greens · AP password",
      icon: KeyRound,
    },
    { href: "/reference/floorplans", label: "Floor plans", icon: Map },
    { href: "/roster", label: "Job roster", icon: UserRound },
  ],
};

export function TDatePage({
  eventId,
  eventName,
  dayOffset,
  previousOffset,
  nextOffset,
  canEdit,
  roster,
  tasks,
  apPassword,
  apAnchorTaskId,
  briefing,
  briefingAnchorTaskId,
}: {
  eventId: string;
  eventName: string;
  dayOffset: number;
  previousOffset: number | null;
  nextOffset: number | null;
  canEdit: boolean;
  roster: { id: string; name: string }[];
  tasks: TaskView[];
  /** Rendered by the server; null on every date except T−0. */
  apPassword?: React.ReactNode;
  /** The task the picker sits under, or null to put it at the foot. */
  apAnchorTaskId?: string | null;
  /** Br. Risk's three calls, under the pre-party meeting. T−0 only. */
  briefing?: React.ReactNode;
  briefingAnchorTaskId?: string | null;
}) {
  const [pending, startTransition] = React.useTransition();
  const action = useAction();
  const [assigning, setAssigning] = React.useState<TaskView | null>(null);
  // A publishing task just ticked: offer to log it. "quick" is the header's button.
  const [offer, setOffer] = React.useState<TaskView | null>(null);
  const [logging, setLogging] = React.useState<{ taskId: string | null } | null>(null);
  const [editing, setEditing] = React.useState<{ task: TaskView | null } | null>(null);

  const done = tasks.filter((task) => task.done).length;
  const hardDeadline = tasks.some((task) => task.isHardDeadline);
  const links = REFERENCE[dayOffset] ?? [];

  /*
   * One line at the top, for the same reason as the handover checklist: the
   * row has already reverted by the time anything can be said about it.
   * Both of these currently only ever return ok, so this is the guard being
   * in place before it is needed rather than after.
   */
  function toggle(task: TaskView) {
    if (!canEdit) return;
    startTransition(async () => {
      const result = await action.run(() => setTaskDone(task.id, !task.done));
      if (result?.ok && !task.done && task.isPost) setOffer(task);
    });
  }

  function assign(brotherId: string | null) {
    if (!assigning) return;
    const task = assigning;
    setAssigning(null);
    startTransition(async () => {
      await action.run(() => setTaskOwner(task.id, brotherId));
    });
  }

  return (
    <>
      {action.error ? (
        <p
          role="alert"
          className="mb-6 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger"
        >
          {action.error}
        </p>
      ) : null}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-subhead text-text-secondary">
          {eventName} · {done}/{tasks.length} complete
        </p>
        {canEdit ? (
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setLogging({ taskId: null })}>
            <Megaphone className="size-4" aria-hidden /> Log a post
          </Button>
        ) : null}
        {hardDeadline ? (
          <StatusPill tone={done === tasks.length ? "ok" : "danger"}>
            Hard deadline
          </StatusPill>
        ) : null}
      </div>

      {offer ? (
        <div role="status" className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-hairline bg-surface px-4 py-3">
          <p className="min-w-0 flex-1 text-subhead">
            <span className="font-medium">Log this as a post?</span>{" "}
            <span className="text-text-secondary">{offer.title}</span>
          </p>
          <Button size="sm" className="min-h-11" onClick={() => { setLogging({ taskId: offer.id }); setOffer(null); }}>
            Log it
          </Button>
          <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setOffer(null)}>
            Not now
          </Button>
        </div>
      ) : null}
      <TaskEditorSheet
        eventId={eventId}
        task={editing?.task ? { ...editing.task, dayOffset } : null}
        defaultOffset={dayOffset}
        roster={roster}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <LogPostSheet eventId={eventId} taskId={logging?.taskId ?? null} open={logging !== null} onOpenChange={(open) => !open && setLogging(null)} />

      <ListSection
        header="Checklist"
        footer={
          canEdit
            ? "Tap a row to complete it. Tap the owner to assign a brother. Edits change this event only."
            : "Read-only."
        }
      >
        {tasks.map((task) => (
          <div
            key={task.id}
            className={cn(
              "flex items-start gap-3 px-4 py-3",
              task.isHardDeadline && !task.done && "bg-danger/5",
            )}
          >
            <button
              type="button"
              onClick={() => toggle(task)}
              disabled={!canEdit || pending}
              aria-pressed={task.done}
              aria-label={
                task.done
                  ? `Mark ${task.title} not done`
                  : `Complete ${task.title}`
              }
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                task.done
                  ? "border-ok bg-ok text-bg"
                  : task.isHardDeadline
                    ? "border-danger"
                    : "border-hairline",
                canEdit && "hover:border-text-tertiary",
              )}
            >
              {task.done ? <Check className="size-3" aria-hidden /> : null}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                {task.timeOfDay ? (
                  <span className="data shrink-0 text-footnote text-text-secondary">
                    {formatTimeOfDay(task.timeOfDay)}
                  </span>
                ) : null}
                <span
                  className={cn(
                    "text-body",
                    task.done && "text-text-tertiary line-through",
                  )}
                >
                  {task.title}
                </span>
              </div>
              {task.detail ? (
                <p className="mt-1 text-footnote text-text-secondary">
                  {task.detail}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => canEdit && setAssigning(task)}
                disabled={!canEdit}
                className={cn(
                  "mt-1.5 text-footnote transition-colors",
                  task.ownerName ? "text-accent-text" : "text-text-tertiary",
                  canEdit && "hover:underline",
                )}
              >
                {task.ownerName ?? (canEdit ? "Assign" : "Unassigned")}
              </button>

              {/*
                The password is drawn at this task, so the picker lives on it
                rather than in a section further down the page. Anchoring is by
                id computed on the server, so a reworded Manual moves the card
                to the foot of the list rather than losing it.
              */}
              {(() => {
                const target = taskHref(task.link, eventId);
                return target ? (
                  <Link
                    href={target.href}
                    // No prefetch: ?event= changes the selection when followed.
                    prefetch={false}
                    {...(target.external ? { target: "_blank", rel: "noreferrer" } : {})}
                    className="mt-1 flex min-h-11 items-center gap-1 text-subhead text-accent-text hover:underline"
                  >
                    {target.label}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                ) : null;
              })()}
              {briefing && briefingAnchorTaskId === task.id ? (
                <div className="mt-3 -ml-8">
                  <p className="section-header mb-2">Br. Risk briefs all three calls</p>
                  {briefing}
                </div>
              ) : null}
              {apPassword && apAnchorTaskId === task.id ? (
                <div className="mt-3 -ml-8">{apPassword}</div>
              ) : null}
            </div>
            {canEdit ? (
              <button
                type="button"
                onClick={() => setEditing({ task })}
                aria-label={`Edit ${task.title}`}
                className="-my-2.5 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-text-tertiary hover:text-text"
              >
                <Pencil className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
        ))}
        {canEdit ? (
          <div className="px-4 py-2">
            <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setEditing({ task: null })}>
              <Plus className="size-4" aria-hidden /> Add a task
            </Button>
          </div>
        ) : null}
      </ListSection>

      {briefing && !briefingAnchorTaskId ? (
        <ListSection header="Risk calls">{briefing}</ListSection>
      ) : null}

      {apPassword && apAnchorTaskId === null ? (
        <ListSection header="After party">{apPassword}</ListSection>
      ) : null}

      {links.length > 0 ? (
        <ListSection
          header="Reference"
          footer={
            dayOffset === -14
              ? "The bulk spirit order takes about two weeks. This is the deadline."
              : undefined
          }
        >
          {links.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex min-h-[3.25rem] items-center gap-3 px-4 py-3 text-body transition-colors hover:bg-surface-2"
            >
              <Icon
                className="size-4 shrink-0 text-text-tertiary"
                aria-hidden
              />
              {label}
            </Link>
          ))}
        </ListSection>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        {previousOffset !== null ? (
          <Button variant="secondary" asChild>
            <Link href={`/timeline/${offsetSlug(previousOffset)}` as Route}>
              <ArrowLeft className="size-4" aria-hidden />
              {offsetLabel(previousOffset)}
            </Link>
          </Button>
        ) : (
          <span />
        )}
        <Button variant="ghost" asChild>
          <Link href="/timeline">Overview</Link>
        </Button>
        {nextOffset !== null ? (
          <Button variant="secondary" asChild>
            <Link href={`/timeline/${offsetSlug(nextOffset)}` as Route}>
              {offsetLabel(nextOffset)}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
        ) : (
          <span />
        )}
      </div>

      <Sheet
        open={assigning !== null}
        onOpenChange={(open) => !open && setAssigning(null)}
        title="Assign owner"
        description={assigning?.title}
      >
        <div className="list-card overflow-hidden rounded-card bg-surface-2">
          <ListButtonRow label="Unassigned" onClick={() => assign(null)} />
          {roster.map((brother) => (
            <ListButtonRow
              key={brother.id}
              label={brother.name}
              selected={assigning?.ownerId === brother.id}
              onClick={() => assign(brother.id)}
            />
          ))}
        </div>
      </Sheet>
    </>
  );
}

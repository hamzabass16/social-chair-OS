"use client";

import { ChevronDown, Send, TriangleAlert, X } from "lucide-react";
import * as React from "react";

import {
  assignBrother,
  moveAssignment,
  unassignBrother,
} from "@/app/(app)/roster/actions";
import { ScoreBreakdown, ScoreValue } from "@/components/app/brother-score";
import { RosterExport } from "@/components/app/roster-export";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { BrotherScore } from "@/lib/brother-score";
import type { ExportInput } from "@/lib/roster-export";
import { createPersistedFlag, usePersistedFlag } from "@/lib/browser-store";
import { useShortcut } from "@/lib/keyboard";
import { formatRange, headcountStatus } from "@/lib/headcount";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Post = {
  id: string;
  area: string;
  name: string;
  brothersRequired: number;
  brothersMax: number;
  brothersNote: string;
  description: string | null;
};
type Shift = { id: string; label: string; time: string };
type Entry = { id: string; brotherId: string; name: string };
type Brother = {
  id: string;
  name: string;
  gradClass: string | null;
  score: BrotherScore | null;
};

type Validation = {
  understaffed: { post: string; shift: string; have: number; need: number }[];
  empty: { post: string; shift: string }[];
  doubleBooked: { name: string; shift: string; posts: string[] }[];
  unassigned: string[];
  filled: number;
  required: number;
  percent: number;
};

/** Off by default: seventeen paragraphs is unreadable at 9:45 PM. */
const descriptionsFlag = createPersistedFlag("roster-descriptions");

/**
 * On by default, matching the Manual: the chair fills a post by thinking
 * "who from the sophomores is free", and a flat list of thirty names buries the classes.
 */
const groupByClassFlag = createPersistedFlag("roster-group-by-class", true);

const UNCLASSED = "No class";

/**
 * Order the assignment list.
 *
 * The score is advisory and only ever does this — it sorts. Anyone can be put
 * on any post regardless of where he lands here, and an unscored brother sorts
 * last by score but is never hidden or disabled.
 */
function orderRoster(roster: Brother[], byClass: boolean) {
  const ranked = [...roster].sort((a, b) => {
    const left = a.score?.score ?? -1;
    const right = b.score?.score ?? -1;
    return right - left || a.name.localeCompare(b.name);
  });

  if (!byClass) return [{ label: null, brothers: ranked }];

  const groups = new Map<string, Brother[]>();
  for (const brother of ranked) {
    const key = brother.gradClass?.trim() || UNCLASSED;
    groups.set(key, [...(groups.get(key) ?? []), brother]);
  }

  // Classes read newest-first the way the chapter says them: the youngest class first.
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (a === UNCLASSED) return 1;
      if (b === UNCLASSED) return -1;
      return b.localeCompare(a);
    })
    .map(([label, brothers]) => ({ label, brothers }));
}

export function RosterBuilder({
  canEdit,
  event,
  posts,
  shifts,
  cells,
  roster,
  rankedBy,
  cohortNote,
  validation,
}: {
  canEdit: boolean;
  event: { name: string; date: string; type: "PARTY" | "DARTY"; riskCalls: ExportInput["riskCalls"] };
  posts: Post[];
  shifts: Shift[];
  cells: Record<string, Entry[]>;
  roster: Brother[];
  /** The term the ordering was computed over, or null when there is no data. */
  rankedBy: string | null;
  /** Who the scores were normalised against — always the active brothers here. */
  cohortNote: string;
  validation: Validation;
}) {
  const [pending, startTransition] = React.useTransition();
  const [picking, setPicking] = React.useState<{ post: Post; shift: Shift } | null>(
    null,
  );
  const [exporting, setExporting] = React.useState(false);
  const [dragging, setDragging] = React.useState<string | null>(null);
  const action = useAction();

  const [showDescriptions, toggleDescriptions] =
    usePersistedFlag(descriptionsFlag);

  const at = (postId: string, shiftId: string) => cells[`${postId}:${shiftId}`] ?? [];

  const doubleBookedNames = new Set(
    validation.doubleBooked.map((row) => `${row.name}:${row.shift}`),
  );

  /*
   * All three of these snapped the brother back to where he was and said
   * nothing. The message goes under the fill bar rather than on the post,
   * because what fails here is nearly always about the whole board — a term
   * that turned read-only in another tab — not about that post.
   */
  function assign(brotherId: string) {
    if (!picking) return;
    const { post, shift } = picking;
    setPicking(null);
    startTransition(async () => {
      await action.run(() => assignBrother(post.id, shift.id, brotherId));
    });
  }

  function remove(assignmentId: string) {
    startTransition(async () => {
      await action.run(() => unassignBrother(assignmentId));
    });
  }

  function drop(postId: string, shiftId: string) {
    if (!dragging) return;
    const id = dragging;
    setDragging(null);
    startTransition(async () => {
      await action.run(() => moveAssignment(id, postId, shiftId));
    });
  }

  useShortcut({
    keys: "e",
    description: "Export roster",
    group: "Roster",
    run: () => setExporting(true),
  });

  const areas = [...new Set(posts.map((post) => post.area))];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between">
            <span className="section-header">Fill</span>
            <span className="data text-subhead">
              {validation.filled}/{validation.required} · {validation.percent}%
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-300",
                validation.percent === 100 ? "bg-ok" : "bg-warn",
              )}
              style={{ width: `${validation.percent}%` }}
            />
          </div>
        </div>
        <Button onClick={() => setExporting(true)}>
          <Send className="size-4" aria-hidden />
          Export
        </Button>
      </div>

      {action.error ? (
        <p
          role="alert"
          className="mb-6 flex gap-2 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {action.error}
        </p>
      ) : null}

      <label className="mb-6 flex items-center justify-between gap-4 rounded-card bg-surface px-4 py-3">
        <span className="min-w-0">
          <span className="block text-body">Show descriptions</span>
          <span className="block text-footnote text-text-secondary">
            Off by default. Seventeen paragraphs is unreadable on the night.
          </span>
        </span>
        <Switch
          checked={showDescriptions}
          onCheckedChange={toggleDescriptions}
          aria-label="Show descriptions"
        />
      </label>

      {validation.doubleBooked.length > 0 ? (
        <div className="mb-6 flex gap-3 rounded-card border border-danger/40 bg-danger/10 px-4 py-3">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          <div className="text-subhead">
            <p className="font-medium">Double-booked</p>
            <ul className="mt-1 space-y-0.5 text-footnote text-text-secondary">
              {validation.doubleBooked.map((row) => (
                <li key={`${row.name}${row.shift}`}>
                  {row.name} — {row.shift}: {row.posts.join(" and ")}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {areas.map((area) => (
        <ListSection key={area} header={area}>
          {posts
            .filter((post) => post.area === area)
            .map((post) => (
              <div key={post.id} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-body">{post.name}</span>
                  <span className="data shrink-0 text-caption text-text-tertiary">
                    {post.brothersRequired === 1 && post.brothersMax === 1 ? "" : formatRange({ min: post.brothersRequired, max: post.brothersMax })}
                  </span>
                </div>
                {post.brothersNote ? <p className="text-footnote text-text-secondary">{post.brothersNote}</p> : null}

                {showDescriptions && post.description ? (
                  <p className="mt-1 text-footnote text-text-secondary">
                    {post.description}
                  </p>
                ) : null}

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {shifts.map((shift) => {
                    const entries = at(post.id, shift.id);
                    const status = headcountStatus(entries.length, { min: post.brothersRequired, max: post.brothersMax });
                    const short = status === "under";
                    return (
                      <div
                        key={shift.id}
                        onDragOver={(dragEvent) => {
                          if (dragging) dragEvent.preventDefault();
                        }}
                        onDrop={() => drop(post.id, shift.id)}
                        className={cn(
                          "rounded-lg border p-2 transition-colors",
                          dragging ? "border-accent-text/50" : "border-hairline",
                          short && entries.length === 0 && "bg-danger/5",
                        )}
                      >
                        <div className="mb-1.5 flex items-baseline justify-between">
                          <span className="section-header">{shift.label}</span>
                          <span className="data text-caption text-text-tertiary">
                            {shift.time}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {entries.map((entry) => {
                            const clash = doubleBookedNames.has(
                              `${entry.name}:${shift.label}`,
                            );
                            return (
                              <span
                                key={entry.id}
                                draggable={canEdit}
                                onDragStart={() => setDragging(entry.id)}
                                onDragEnd={() => setDragging(null)}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-md px-2 py-1 text-footnote",
                                  canEdit && "cursor-grab active:cursor-grabbing",
                                  clash
                                    ? "bg-danger/15 text-danger"
                                    : "bg-surface-2 text-text",
                                )}
                              >
                                {entry.name}
                                {canEdit ? (
                                  <button
                                    type="button"
                                    onClick={() => remove(entry.id)}
                                    disabled={pending}
                                    aria-label={`Remove ${entry.name} from ${post.name}, ${shift.label}`}
                                    className="text-text-tertiary hover:text-danger"
                                  >
                                    <X className="size-3" aria-hidden />
                                  </button>
                                ) : null}
                              </span>
                            );
                          })}

                          {status !== "within" && entries.length > 0 ? (
                            // Advisory, never blocking: the chair may run a post short or over on purpose.
                            <span className="basis-full text-caption text-warn">
                              {status === "under" ? `Below the minimum of ${post.brothersRequired}` : `Above the maximum of ${post.brothersMax}`}
                            </span>
                          ) : null}
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => setPicking({ post, shift })}
                              disabled={pending}
                              // Seventeen buttons reading only "Assign" is
                              // unusable with a screen reader.
                              aria-label={`${entries.length === 0 ? "Assign" : "Add"} a brother to ${post.name}, ${shift.label}`}
                              className={cn(
                                "rounded-md border border-dashed px-2 py-1 text-footnote transition-colors",
                                short
                                  ? "border-warn/50 text-warn hover:border-warn"
                                  : "border-hairline text-text-tertiary hover:border-text-tertiary hover:text-text",
                              )}
                            >
                              {entries.length === 0 ? "Assign" : "Add"}
                            </button>
                          ) : entries.length === 0 ? (
                            <span className="text-footnote text-text-tertiary">
                              Unassigned
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
        </ListSection>
      ))}

      {validation.unassigned.length > 0 ? (
        <ListSection
          header="Not on the roster"
          footer="Every brother except the Social Chair, President, and Vice President works a post."
        >
          <p className="px-4 py-3 text-subhead text-text-secondary">
            {validation.unassigned.join(", ")}
          </p>
        </ListSection>
      ) : null}

      <Sheet
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        title={picking ? picking.post.name : ""}
        description={picking ? `${picking.shift.label} · ${picking.shift.time}` : undefined}
      >
        {picking ? (
          <BrotherPicker
            // Keyed so opening a different cell remounts: the expanded
            // breakdown belongs to the list you were looking at, and resetting
            // it in an effect is the set-state-in-effect trap.
            key={`${picking.post.id}:${picking.shift.id}`}
            roster={roster}
            assigned={
              new Set(
                at(picking.post.id, picking.shift.id).map(
                  (entry) => entry.brotherId,
                ),
              )
            }
            rankedBy={rankedBy}
            cohortNote={cohortNote}
            onAssign={assign}
          />
        ) : null}
      </Sheet>

      <RosterExport
        open={exporting}
        onOpenChange={setExporting}
        event={event}
        posts={posts}
        shifts={shifts}
        cells={cells}
        filled={validation.filled}
        required={validation.required}
        defaultWithDescriptions={showDescriptions}
      />
    </>
  );
}

/**
 * The assignment list.
 *
 * Ordered by the Manual's weighted score, grouped by pledge class, because that
 * is how the chair thinks about filling a post: who from the youngest class is around. The
 * ordering is the only thing the score does — every brother stays tappable
 * wherever he lands, and one already on this post is disabled rather than
 * removed so the chair can see he is there.
 */
function BrotherPicker({
  roster,
  assigned,
  rankedBy,
  cohortNote,
  onAssign,
}: {
  roster: Brother[];
  assigned: Set<string>;
  rankedBy: string | null;
  cohortNote: string;
  onAssign: (brotherId: string) => void;
}) {
  const [byClass, setByClass] = usePersistedFlag(groupByClassFlag);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const groups = React.useMemo(
    () => orderRoster(roster, byClass),
    [roster, byClass],
  );

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-4 px-1">
        <p className="text-footnote text-text-secondary">
          {rankedBy
            ? `Ranked by ${rankedBy}. ${cohortNote} Advisory — assign anyone.`
            : "Ranked by competency only; no events counted yet."}
        </p>
        <label className="flex shrink-0 items-center gap-2 text-footnote text-text-secondary">
          By class
          <Switch
            checked={byClass}
            onCheckedChange={setByClass}
            aria-label="Group the roster by pledge class"
          />
        </label>
      </div>

      <div className="space-y-5">
        {groups.map((group) => (
          <div key={group.label ?? "all"}>
            {group.label ? (
              <p className="section-header mb-1.5 px-1">{group.label}</p>
            ) : null}
            <div className="list-card overflow-hidden rounded-card bg-surface-2">
              {group.brothers.map((brother) => {
                const already = assigned.has(brother.id);
                const open = expanded === brother.id;
                return (
                  <div key={brother.id}>
                    <div
                      className={cn(
                        "flex items-stretch",
                        open && "bg-surface",
                      )}
                    >
                      <button
                        type="button"
                        disabled={already}
                        onClick={() => onAssign(brother.id)}
                        className={cn(
                          "flex min-h-[3.25rem] min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left text-body transition-colors",
                          already
                            ? "text-text-tertiary"
                            : "hover:bg-surface active:bg-surface",
                        )}
                      >
                        <span className="truncate">{brother.name}</span>
                        {already ? (
                          <span className="data ml-auto shrink-0 text-caption text-text-tertiary">
                            on this post
                          </span>
                        ) : !byClass && brother.gradClass ? (
                          <span className="data ml-auto shrink-0 text-caption text-text-tertiary">
                            {brother.gradClass}
                          </span>
                        ) : null}
                      </button>

                      {brother.score ? (
                        <button
                          type="button"
                          onClick={() => setExpanded(open ? null : brother.id)}
                          aria-expanded={open}
                          aria-label={`Why ${brother.name} is ranked here`}
                          className="flex min-h-[3.25rem] shrink-0 items-center gap-1.5 pl-3 pr-4 transition-colors hover:bg-surface active:bg-surface"
                        >
                          <ScoreValue
                            score={brother.score.score}
                            className="text-subhead"
                          />
                          <ChevronDown
                            aria-hidden
                            className={cn(
                              "size-3.5 text-text-tertiary transition-transform duration-200 motion-reduce:transition-none",
                              open && "rotate-180",
                            )}
                          />
                        </button>
                      ) : null}
                    </div>

                    {open && brother.score ? (
                      <div className="bg-surface px-4 pb-4 pt-1">
                        <ScoreBreakdown score={brother.score} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

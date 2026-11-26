"use client";

import {
  Check,
  Plus,
  SlidersHorizontal,
  TriangleAlert,
  UserRoundX,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { ScoreBreakdown, ScoreValue } from "@/components/app/brother-score";
import { PageBody } from "@/components/ui/page-body";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
  SelectionBox,
  type SortDirection,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { ListButtonRow, ListRow, ListSection } from "@/components/ui/list";
import { GuideLink } from "@/components/app/guide-link";
import { PageHeader } from "@/components/ui/page-header";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { StatusPill } from "@/components/ui/status";
import { Switch } from "@/components/ui/switch";
import {
  COMPONENT_LABELS,
  type BrotherScore,
  type ScoreWeights,
  type WeightKey,
} from "@/lib/brother-score";
import type { Brother } from "@/lib/db/schema";
import { useShortcut } from "@/lib/keyboard";
import { haptic } from "@/lib/utils";

import {
  createBrother,
  setBrothersActive,
  setRosterWeights,
  updateBrother,
  type BrotherInput,
} from "./actions";

type Ranked = Brother & { score: BrotherScore | null };
type Draft = BrotherInput & { active: boolean };
type SortKey = "name" | "gradClass" | "status" | "score";

const EMPTY: Draft = {
  name: "",
  gradClass: "",
  phone: "",
  email: "",
  competency: "",
  voluntaryHelp: "0",
  active: true,
};

const WEIGHT_ORDER: WeightKey[] = [
  "invites",
  "competency",
  "voluntaryHelp",
  "revenue",
  "ratio",
];

const SCOPES = [
  { value: "TERM", label: "This term" },
  { value: "RECENT3", label: "Last 3" },
  { value: "ALL", label: "All time" },
];

export function BrothersScreen({
  roster,
  canEdit,
  weights,
  usingDefaultWeights,
  defaultWeights,
  scope,
  scopeLabel,
  cohortNote,
  totals,
  outOfView,
  eventCount,
  unreliable,
}: {
  roster: Ranked[];
  canEdit: boolean;
  weights: ScoreWeights;
  usingDefaultWeights: boolean;
  defaultWeights: ScoreWeights;
  scope: string;
  scopeLabel: string;
  /** Who the scores were normalised against; differs by scope, so it is said. */
  cohortNote: string;
  /** The whole roster, whatever this view lists — it is also the directory. */
  totals: { active: number; inactive: number };
  /** Brothers not in this view. Said, so nobody thinks a brother was lost. */
  outOfView: number;
  eventCount: number;
  unreliable: { name: string; note: string }[];
}) {
  const [editing, setEditing] = React.useState<Ranked | null>(null);
  const [draft, setDraft] = React.useState<Draft>(EMPTY);
  const [open, setOpen] = React.useState(false);
  const [tuning, setTuning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  // revalidatePath marks the route stale but does not repaint the tree that
  // called the action, so the refresh is asked for explicitly.
  const router = useRouter();

  const [sort, setSort] = React.useState<{ key: SortKey; dir: SortDirection }>({
    key: "score",
    dir: "desc",
  });
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const lastClicked = React.useRef<string | null>(null);

  const active = roster.filter((brother) => brother.active);
  const inactive = roster.filter((brother) => !brother.active);

  const sorted = React.useMemo(() => {
    const rows = [...roster];
    const factor = sort.dir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      if (sort.key === "status") {
        return (Number(b.active) - Number(a.active)) * factor;
      }
      if (sort.key === "score") {
        /*
         * Unscored sorts last in either direction. "We do not know" is not a
         * low score, and floating those rows to the top on an ascending sort
         * would read as though it were.
         */
        const left = a.score?.score ?? null;
        const right = b.score?.score ?? null;
        if (left === null && right === null) return a.name.localeCompare(b.name);
        if (left === null) return 1;
        if (right === null) return -1;
        return (left - right) * factor || a.name.localeCompare(b.name);
      }
      const left = (sort.key === "name" ? a.name : (a.gradClass ?? "")) || "";
      const right = (sort.key === "name" ? b.name : (b.gradClass ?? "")) || "";
      return left.localeCompare(right) * factor;
    });
    return rows;
  }, [roster, sort]);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "score" ? "desc" : "asc" },
    );
  }

  function openNew() {
    setEditing(null);
    setDraft(EMPTY);
    setError(null);
    setOpen(true);
  }

  /**
   * Viewers open the same sheet, read-only. The breakdown lives in it, and a
   * past chair reviewing the roster deserves the same answer to "why is he
   * ranked there" as the person who can change it.
   */
  function openBrother(brother: Ranked) {
    setEditing(brother);
    setDraft({
      name: brother.name,
      gradClass: brother.gradClass ?? "",
      phone: brother.phone ?? "",
      email: brother.email ?? "",
      competency: brother.competency === null ? "" : String(brother.competency),
      voluntaryHelp: String(brother.voluntaryHelp),
      active: brother.active,
    });
    setError(null);
    setOpen(true);
  }

  function save() {
    setError(null);
    startSaving(async () => {
      const { active: nextActive, ...values } = draft;
      const result = editing
        ? await updateBrother(editing.id, values)
        : await createBrother(values);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (editing && nextActive !== editing.active) {
        await setBrothersActive([editing.id], nextActive);
      }

      haptic();
      setOpen(false);
      router.refresh();
    });
  }

  /** Shift-click extends from the last row clicked, as in a file manager. */
  function selectRow(brother: Ranked, event: React.MouseEvent) {
    const id = brother.id;
    // Both of these are read now, not inside the updater: the updater runs
    // during a later render, by which point the event has been released and
    // the anchor below has already been reassigned to this row.
    const extend = event.shiftKey;
    const anchor = lastClicked.current;
    setSelected((current) => {
      const next = new Set(current);
      if (extend && anchor) {
        const from = sorted.findIndex((row) => row.id === anchor);
        const to = sorted.findIndex((row) => row.id === id);
        if (from !== -1 && to !== -1) {
          const [start, end] = from < to ? [from, to] : [to, from];
          for (let i = start; i <= end; i++) next.add(sorted[i].id);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastClicked.current = id;
  }

  function bulkSetActive(nextActive: boolean) {
    const ids = [...selected];
    if (ids.length === 0) return;
    startSaving(async () => {
      const result = await setBrothersActive(ids, nextActive);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      setSelected(new Set());
      router.refresh();
    });
  }

  const allSelected = selected.size > 0 && selected.size === sorted.length;
  const unrated = active.filter((brother) => brother.competency === null).length;

  useShortcut(
    canEdit
      ? {
          keys: "mod+a",
          description: "Select all brothers",
          group: "Brothers",
          run: () => setSelected(new Set(sorted.map((row) => row.id))),
        }
      : null,
  );

  useShortcut(
    selected.size > 0
      ? {
          keys: "escape",
          description: "Clear selection",
          group: "Brothers",
          run: () => setSelected(new Set()),
        }
      : null,
  );

  useShortcut(
    canEdit
      ? {
          keys: "n",
          description: "New brother",
          group: "Brothers",
          run: openNew,
        }
      : null,
  );

  return (
    <>
      <PageHeader
        title="Brothers"
        help={<GuideLink />}
        subtitle={`${totals.active} active · ${totals.inactive} inactive`}
        action={
          canEdit ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setTuning(true)}
              >
                <SlidersHorizontal className="size-4" aria-hidden />
                Weights
              </Button>
              <Button size="sm" variant="secondary" onClick={openNew}>
                <Plus className="size-4" aria-hidden />
                Add
              </Button>
            </div>
          ) : null
        }
      />

      <PageBody>
        {roster.length === 0 ? (
          <EmptyState
            icon={UserRoundX}
            title="No brothers on roster."
            instruction={
              canEdit
                ? "Add the first brother to start assigning posts."
                : "The Social Chair adds brothers to the roster."
            }
            action={
              canEdit ? <Button onClick={openNew}>Add brother</Button> : null
            }
          />
        ) : null}

        {roster.length > 0 ? (
          <div className="mb-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="section-header">Ranked over</p>
              <Segmented
                options={SCOPES}
                value={SCOPES.some((item) => item.value === scope) ? scope : "TERM"}
                onChange={(next) =>
                  router.push(
                    next === "TERM"
                      ? "/more/brothers"
                      : `/more/brothers?scope=${next}`,
                  )
                }
                label="What the computed part of the score is counted over"
                className="w-full sm:w-auto"
              />
            </div>
            <p className="mt-2 text-footnote text-text-secondary">
              {eventCount === 0
                ? `No events counted in ${scopeLabel.toLowerCase()} — only competency is scored.`
                : `${scopeLabel} · ${eventCount} event${eventCount === 1 ? "" : "s"} counted. ${cohortNote} The score sorts the assignment list; it never assigns.`}
              {outOfView > 0
                ? ` ${outOfView} inactive brother${outOfView === 1 ? " is" : "s are"} listed only in All time.`
                : ""}
              {unrated > 0
                ? ` ${unrated} of ${active.length} unrated — their competency weight is spread across what they do have.`
                : ""}
            </p>
            {unreliable.length > 0 ? (
              <p className="mt-1.5 text-footnote text-warn">
                {unreliable.map((event) => event.name).join(", ")} carr
                {unreliable.length === 1 ? "ies" : "y"} a data-quality note.
                Invite counts come from the submission and stand; anything
                derived from a decision does not.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Phone: grouped inset lists. */}
        <div className="lg:hidden">
          {active.length > 0 ? (
            <ListSection
              header="Active"
              // Alphabetical, deliberately. This screen is a directory and the
              // place competency gets rated one brother at a time; the score
              // does its ordering where assignments happen.
              footer="Alphabetical. The score orders the assignment list, not this one."
            >
              {active.map((brother) => (
                <ListButtonRow
                  key={brother.id}
                  label={brother.name}
                  value={
                    <span className="flex items-baseline gap-2.5">
                      <span className="data text-caption text-text-tertiary">
                        {brother.gradClass ?? ""}
                      </span>
                      <ScoreValue score={brother.score?.score ?? null} />
                    </span>
                  }
                  onClick={() => openBrother(brother)}
                />
              ))}
            </ListSection>
          ) : null}

          {inactive.length > 0 ? (
            <ListSection
              header="Inactive"
              footer="Inactive brothers are hidden from assignment but stay in past rosters and the inviter leaderboard."
            >
              {inactive.map((brother) => (
                <ListButtonRow
                  key={brother.id}
                  label={brother.name}
                  // Scored only in All Time, where the cohort includes them.
                  value={
                    <span className="flex items-baseline gap-2.5">
                      <span className="data text-caption text-text-tertiary">
                        {brother.gradClass ?? ""}
                      </span>
                      {brother.score ? <ScoreValue score={brother.score.score} /> : null}
                    </span>
                  }
                  onClick={() => openBrother(brother)}
                  className="text-text-secondary"
                />
              ))}
            </ListSection>
          ) : null}
        </div>

        {/* Laptop: one sortable table, the whole roster at once. */}
        {roster.length > 0 ? (
          <div className="hidden lg:block">
            <div className="mb-3 flex h-9 items-center justify-between">
              <p className="text-footnote text-text-secondary">
                {selected.size > 0
                  ? `${selected.size} selected`
                  : "Roster is global. Deactivate rather than delete."}
              </p>
              {selected.size > 0 && canEdit ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => bulkSetActive(true)}
                    disabled={saving}
                  >
                    Reactivate
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => bulkSetActive(false)}
                    disabled={saving}
                  >
                    Deactivate
                  </Button>
                </div>
              ) : null}
            </div>

            <DataTable>
              <DataTableHead>
                {canEdit ? (
                  <DataTableHeader width="2.75rem">
                    <SelectionBox
                      label="Select all brothers"
                      checked={allSelected}
                      indeterminate={selected.size > 0 && !allSelected}
                      onToggle={() =>
                        setSelected(
                          allSelected
                            ? new Set()
                            : new Set(sorted.map((row) => row.id)),
                        )
                      }
                    />
                  </DataTableHeader>
                ) : null}
                <DataTableHeader
                  sortable
                  sorted={sort.key === "name" ? sort.dir : null}
                  onSort={() => toggleSort("name")}
                >
                  Name
                </DataTableHeader>
                <DataTableHeader
                  sortable
                  sorted={sort.key === "gradClass" ? sort.dir : null}
                  onSort={() => toggleSort("gradClass")}
                  width="7rem"
                >
                  Class
                </DataTableHeader>
                <DataTableHeader width="13rem">Email</DataTableHeader>
                <DataTableHeader width="7rem" align="right">
                  Competency
                </DataTableHeader>
                <DataTableHeader width="5rem" align="right">
                  Help
                </DataTableHeader>
                <DataTableHeader
                  sortable
                  sorted={sort.key === "score" ? sort.dir : null}
                  onSort={() => toggleSort("score")}
                  width="5.5rem"
                  align="right"
                >
                  Score
                </DataTableHeader>
                <DataTableHeader
                  sortable
                  sorted={sort.key === "status" ? sort.dir : null}
                  onSort={() => toggleSort("status")}
                  width="7rem"
                  align="right"
                >
                  Status
                </DataTableHeader>
              </DataTableHead>
              <tbody>
                {sorted.map((brother) => (
                  <DataTableRow
                    key={brother.id}
                    selected={selected.has(brother.id)}
                    onClick={() => openBrother(brother)}
                  >
                    {canEdit ? (
                      <DataTableCell>
                        <SelectionBox
                          label={`Select ${brother.name}`}
                          checked={selected.has(brother.id)}
                          onToggle={(event) => selectRow(brother, event)}
                        />
                      </DataTableCell>
                    ) : null}
                    <DataTableCell
                      className={brother.active ? undefined : "text-text-secondary"}
                    >
                      {brother.name}
                    </DataTableCell>
                    <DataTableCell mono muted>
                      {brother.gradClass ?? "—"}
                    </DataTableCell>
                    <DataTableCell muted className="truncate">
                      {brother.email ?? "—"}
                    </DataTableCell>
                    <DataTableCell mono muted align="right">
                      {brother.competency ?? "—"}
                    </DataTableCell>
                    <DataTableCell mono muted align="right">
                      {brother.voluntaryHelp}
                    </DataTableCell>
                    <DataTableCell align="right">
                      <ScoreValue score={brother.score?.score ?? null} />
                    </DataTableCell>
                    <DataTableCell align="right">
                      <StatusPill tone={brother.active ? "ok" : "neutral"}>
                        {brother.active ? "Active" : "Inactive"}
                      </StatusPill>
                    </DataTableCell>
                  </DataTableRow>
                ))}
              </tbody>
            </DataTable>
          </div>
        ) : null}
      </PageBody>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={editing ? editing.name : "New brother"}
        description={editing ? undefined : "Name is the only required field."}
        footer={
          canEdit ? (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button className="flex-1" onClick={save} loading={saving}>
                Save
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => setOpen(false)}
            >
              Close
            </Button>
          )
        }
      >
        <div className="list-card overflow-hidden rounded-card bg-surface-2">
          <Field
            label="Name"
            value={draft.name}
            autoFocus={!editing}
            readOnly={!canEdit}
            onChange={(event) =>
              setDraft((current) => ({ ...current, name: event.target.value }))
            }
            placeholder="Full name"
          />
          <Field
            label="Class"
            value={draft.gradClass ?? ""}
            readOnly={!canEdit}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                gradClass: event.target.value,
              }))
            }
            placeholder="Class year"
          />
          <Field
            label="Phone"
            type="tel"
            value={draft.phone ?? ""}
            readOnly={!canEdit}
            onChange={(event) =>
              setDraft((current) => ({ ...current, phone: event.target.value }))
            }
            placeholder="Optional"
          />
          <Field
            label="Email"
            type="email"
            value={draft.email ?? ""}
            readOnly={!canEdit}
            onChange={(event) =>
              setDraft((current) => ({ ...current, email: event.target.value }))
            }
            placeholder="Optional"
          />
        </div>

        <div className="list-card mt-6 overflow-hidden rounded-card bg-surface-2">
          <Field
            label="Competency"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            value={draft.competency}
            readOnly={!canEdit}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                competency: event.target.value,
              }))
            }
            placeholder="0–100, blank if unrated"
          />
          <Field
            label="Help"
            type="number"
            inputMode="numeric"
            min={0}
            value={draft.voluntaryHelp}
            readOnly={!canEdit}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                voluntaryHelp: event.target.value,
              }))
            }
            placeholder="Contributions logged"
          />
        </div>
        <p className="mt-2 px-1 text-footnote text-text-secondary">
          Blank competency is not zero. An unrated brother is scored on
          everything else rather than sunk for a rating nobody has given him.
        </p>

        {editing?.score ? (
          <div className="mt-6 rounded-card bg-surface-2 px-4 py-4">
            <div className="mb-3 flex items-baseline justify-between">
              <span className="section-header">Score · {scopeLabel}</span>
              <ScoreValue score={editing.score.score} className="text-title-3" />
            </div>
            <ScoreBreakdown score={editing.score} />
            <p className="mt-3 text-footnote text-text-secondary">{cohortNote}</p>
          </div>
        ) : null}

        {editing ? (
          <div className="list-card mt-6 overflow-hidden rounded-card bg-surface-2">
            <ListRow
              label="Active"
              detail={
                draft.active
                  ? "Appears in assignment pickers."
                  : "Hidden from assignment. History is kept."
              }
              trailing={
                <Switch
                  checked={draft.active}
                  disabled={!canEdit}
                  onCheckedChange={(checked) =>
                    setDraft((current) => ({ ...current, active: checked }))
                  }
                  aria-label="Active"
                />
              }
            />
          </div>
        ) : null}

        {error ? (
          <p className="mt-4 px-1 text-subhead text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </Sheet>

      <WeightsSheet
        // Remounts on open, so an abandoned edit does not survive to the next
        // one — reset by remount rather than by an effect.
        key={tuning ? "open" : "closed"}
        open={tuning}
        onOpenChange={setTuning}
        weights={weights}
        defaults={defaultWeights}
        usingDefaults={usingDefaultWeights}
        onSaved={() => {
          setTuning(false);
          router.refresh();
        }}
      />
    </>
  );
}

/**
 * The Manual's hierarchy, as numbers.
 *
 * They must add to 100. The score renormalises regardless, but a chair reading
 * "50 / 30 / 10 / 5 / 5" is reading percentages, and percentages that do not
 * add up quietly stop meaning anything.
 */
function WeightsSheet({
  open,
  onOpenChange,
  weights,
  defaults,
  usingDefaults,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weights: ScoreWeights;
  defaults: ScoreWeights;
  usingDefaults: boolean;
  onSaved: () => void;
}) {
  const asDraft = (source: ScoreWeights) =>
    Object.fromEntries(
      WEIGHT_ORDER.map((key) => [key, String(source[key])]),
    ) as Record<WeightKey, string>;

  const [draft, setDraft] = React.useState(() => asDraft(weights));
  const [error, setError] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();

  const numbers = WEIGHT_ORDER.map((key) => Number(draft[key]));
  const total = numbers.reduce(
    (sum, value) => sum + (Number.isFinite(value) ? value : 0),
    0,
  );
  const valid = total === 100 && numbers.every((value) => Number.isInteger(value));

  function save() {
    setError(null);
    startSaving(async () => {
      const result = await setRosterWeights(
        Object.fromEntries(
          WEIGHT_ORDER.map((key) => [key, Number(draft[key])]),
        ) as ScoreWeights,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      onSaved();
    });
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Scoring weights"
      description="The Manual's hierarchy. Sixty percent is computed; forty is your judgement."
      footer={
        <div className="flex gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={save}
            loading={saving}
            disabled={!valid}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="list-card overflow-hidden rounded-card bg-surface-2">
        {WEIGHT_ORDER.map((key) => (
          <Field
            key={key}
            label={COMPONENT_LABELS[key]}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            value={draft[key]}
            onChange={(event) =>
              setDraft((current) => ({ ...current, [key]: event.target.value }))
            }
          />
        ))}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-4 px-1">
        <span className="text-footnote text-text-secondary">
          {usingDefaults ? "Currently the Manual's defaults." : "Tuned."}{" "}
          <button
            type="button"
            className="underline underline-offset-2 hover:text-text"
            onClick={() => setDraft(asDraft(defaults))}
          >
            Reset
          </button>
        </span>
        {/* Figure in a text token, state on the glyph: ok green on this surface
            is 4.18:1, short of 4.5 for text this size. */}
        <span className="data flex items-center gap-1.5 text-subhead text-text">
          {valid ? (
            <Check className="size-3.5 text-ok" aria-hidden />
          ) : (
            <TriangleAlert className="size-3.5 text-warn" aria-hidden />
          )}
          {total} / 100
        </span>
      </div>

      <p className="mt-4 px-1 text-footnote text-text-secondary">
        A component set to zero drops out of the score entirely rather than
        scoring everyone nil on it.
      </p>

      {error ? (
        <p className="mt-4 px-1 text-subhead text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </Sheet>
  );
}

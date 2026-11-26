"use client";

import { Flag, Lock, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import * as React from "react";

import { createTactic, recordVerdict, removeTactic, updateTactic, type BetInput } from "@/app/(app)/events/[id]/tactic-actions";
import { ArrivalChart, type ArrivalSeries, type Marker } from "@/components/app/arrival-chart";
import { Button } from "@/components/ui/button";
import { ListRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { CHANNELS } from "@/lib/posts";
import {
  BASELINE_MAX,
  TACTIC_TYPE_KEYS,
  TACTIC_TYPES,
  TARGET_KEYS,
  TARGET_KIND_KEYS,
  TARGET_METRIC_KEYS,
  TARGET_METRICS,
  TARGETS,
  VERDICT_KEYS,
  VERDICTS,
  defaultCostPerUse,
  describePartial,
  formatMetric,
  formatPercent,
  type Readout,
  type TacticType,
  type Target,
  type TargetKind,
  type TargetMetric,
  type Verdict,
} from "@/lib/tactics";
import { fromHouseWallClock, houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

/*
 * A party's tactics on its page. Before doors: the bet, editable. After: the
 * bet locked, the readout against the baseline, and the verdict. Everything
 * here is plain data the server computed; the component only shows it and
 * sends the chair's edits back through the actions.
 */

export type TacticView = {
  id: string;
  type: TacticType;
  description: string;
  target: Target;
  cap: number | null;
  windowEndsAt: string | null;
  announcedOn: string | null;
  announcedVia: string | null;
  costPerUse: number | null;
  hypothesis: string;
  targetMetric: TargetMetric;
  targetKind: TargetKind;
  targetValue: number;
  targetSentence: string;
  baselineEventIds: string[];
  baselineNames: string[];
  /** Baseline events whose figures could not be read, so the mean rests on fewer. */
  baselineUnreadable: number;
  resultNotes: string | null;
  verdict: Verdict | null;
  verdictReason: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  recordedAfterDoors: boolean;
  readout: Readout | null;
  chart: { current: ArrivalSeries; past: ArrivalSeries[]; markers: Marker[] } | null;
};

export type BaselineCandidate = { id: string; name: string; date: string; type: string };
export type TacticDefaults = { baselineEventIds: string[]; girlsPrice: number | null; guysPrice: number | null };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none disabled:opacity-50";
const label = "grid gap-1 text-footnote text-text-secondary";

const money = (value: number) => formatMetric("revenue", value);

export function TacticsSection({
  eventId,
  canEdit,
  termEnded,
  locked,
  tactics,
  candidates,
  defaults,
}: {
  eventId: string;
  canEdit: boolean;
  /** The event's term has ended: history, read by anyone and written by no one. */
  termEnded: boolean;
  /** Doors have opened: the hypothesis and baseline are locked, and a new tactic is marked as recorded after the party. */
  locked: boolean;
  tactics: TacticView[];
  candidates: BaselineCandidate[];
  defaults: TacticDefaults;
}) {
  const [editing, setEditing] = React.useState<TacticView | "new" | null>(null);
  const action = useAction();

  return (
    <ListSection
      header="Tactics"
      footer="A promo is a bet: write it down before doors, judge it after. One party isn't proof, so run a tactic more than once before calling it. Every tactic joins the Tactics log in Analytics. A tactic that should become a standard goes through Settings → Standards, with the readout as the reason."
    >
      {action.error ? (
        <p role="alert" className="px-4 py-2 text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      {tactics.length === 0 ? (
        <p className="px-4 py-3 text-subhead text-text-secondary">
          {locked
            ? "None recorded. Doors have opened, so a tactic added now is marked as recorded after the party; add it anyway, so it reaches the log."
            : "None recorded. Trying something for this party, a free-entry window, a discount, a drink deal? Write it down before doors open: what, for whom, and what you expect it to do."}
        </p>
      ) : (
        tactics.map((tactic) => (
          <TacticCard
            key={tactic.id}
            tactic={tactic}
            canEdit={canEdit}
            termEnded={termEnded}
            locked={locked}
            onEdit={() => setEditing(tactic)}
            onRemove={() => {
              if (window.confirm("Remove this tactic? Before doors it leaves no record.")) void action.run(() => removeTactic(tactic.id));
            }}
          />
        ))
      )}
      {canEdit ? (
        <div className="px-4 py-2">
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> Add a tactic
          </Button>
          <TacticSheet
            key={editing === "new" ? "new" : (editing?.id ?? "closed")}
            eventId={eventId}
            open={editing !== null}
            onOpenChange={(open) => {
              if (!open) setEditing(null);
            }}
            existing={editing === "new" ? null : editing}
            locked={locked}
            candidates={candidates}
            defaults={defaults}
          />
        </div>
      ) : null}
    </ListSection>
  );
}

function TacticCard({
  tactic,
  canEdit,
  termEnded,
  locked,
  onEdit,
  onRemove,
}: {
  tactic: TacticView;
  canEdit: boolean;
  termEnded: boolean;
  locked: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const meta = [
    `For ${TARGETS[tactic.target].toLowerCase()}`,
    tactic.cap !== null ? `cap ${tactic.cap.toLocaleString("en-US")}` : null,
    tactic.windowEndsAt ? `until ${houseTime(tactic.windowEndsAt, "EEE d MMM, h:mm a")}` : null,
    tactic.announcedOn ? `announced ${houseTime(`${tactic.announcedOn}T12:00:00`, "d MMM")}${tactic.announcedVia ? ` via ${tactic.announcedVia}` : ""}` : null,
    tactic.costPerUse !== null ? `${money(tactic.costPerUse)} per use` : null,
  ].filter(Boolean);

  return (
    <div className="border-b border-hairline px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-start gap-2">
        <Flag className="mt-1 size-4 shrink-0 text-text-tertiary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-body">
            <span className="font-medium">{TACTIC_TYPES[tactic.type]}</span>
            <span className="text-text-secondary"> · </span>
            {tactic.description}
          </p>
          <p className="mt-0.5 text-footnote text-text-secondary">{meta.join(" · ")}</p>
        </div>
        {tactic.recordedAfterDoors ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-warn/15 px-1.5 py-0.5 text-caption font-medium text-warn">
            <TriangleAlert className="size-3" aria-hidden />
            Recorded after the party
          </span>
        ) : null}
        {canEdit ? (
          <span className="flex shrink-0 items-center gap-1">
            <button type="button" aria-label={`Edit the tactic ${tactic.description}`} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text" onClick={onEdit}>
              <Pencil className="size-4" aria-hidden />
            </button>
            {!locked ? (
              <button type="button" aria-label={`Remove the tactic ${tactic.description}`} className="-mr-3 flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-danger" onClick={onRemove}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            ) : null}
          </span>
        ) : null}
      </div>

      <div className="mt-3 rounded-card bg-surface-2 px-3 py-2 text-subhead">
        <p>
          <span className="text-text-secondary">Bet: </span>
          {tactic.hypothesis}
        </p>
        <p className="mt-1">
          <span className="text-text-secondary">Target: </span>
          {tactic.targetSentence}
        </p>
        <p className="mt-1 text-footnote text-text-secondary">
          Compared with {tactic.baselineNames.length > 0 ? tactic.baselineNames.join(", ") : "no baseline events"}.
          {locked ? (
            <span className="ml-2 inline-flex items-center gap-1">
              <Lock className="size-3" aria-hidden /> Locked at doors
            </span>
          ) : null}
        </p>
        <p className="mt-1 text-footnote text-text-tertiary">
          Recorded by {tactic.createdBy ?? "an operator"}, {tactic.createdAt}.
        </p>
      </div>

      {tactic.readout ? <ReadoutView tactic={tactic} readout={tactic.readout} canEdit={canEdit} termEnded={termEnded} /> : null}
    </div>
  );
}

function ReadoutView({ tactic, readout, canEdit, termEnded }: { tactic: TacticView; readout: Readout; canEdit: boolean; termEnded: boolean }) {
  const [changing, setChanging] = React.useState(false);
  const verdictTone = tactic.verdict === "WORKED" ? "text-accent-text" : tactic.verdict === "DIDNT_WORK" ? "text-danger" : "text-warn";

  return (
    <div className="mt-3">
      <h3 className="section-header mb-2">Readout</h3>
      {tactic.chart ? (
        <ArrivalChart
          className="mb-3"
          caption="Sign-ups over the run-up: this event against the baseline"
          summary={tactic.chart.past.length === 0 ? "No baseline event has a curve to compare with." : null}
          current={tactic.chart.current}
          past={tactic.chart.past}
          markers={tactic.chart.markers}
        />
      ) : (
        <p className="mb-3 text-footnote text-text-secondary">No arrival curve: this event&apos;s import carries no submission times.</p>
      )}
      {tactic.baselineUnreadable > 0 ? (
        <p className="mb-2 flex gap-2 text-footnote text-warn">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {tactic.baselineUnreadable === 1 ? "One baseline event" : `${tactic.baselineUnreadable} baseline events`} could not be read, so the baseline rests on the others.
        </p>
      ) : null}
      <div className="rounded-card border border-hairline">
        {readout.comparisons.map((row) => (
          <ListRow
            key={row.key}
            label={row.label}
            detail={`${row.baseline === null ? "No baseline figure" : `Baseline ${formatMetric(row.key, row.baseline)} over ${row.baselineEvents} ${row.baselineEvents === 1 ? "event" : "events"}`}${describePartial(row) ? `. ${describePartial(row)}` : ""}`}
            value={
              <span className={cn(row.lift !== null && row.lift < 0 ? "text-danger" : row.lift !== null && row.lift > 0 ? "text-accent-text" : undefined)}>
                {formatMetric(row.key, row.event)}
                {row.lift !== null ? ` · ${formatPercent(row.lift)}` : ""}
              </span>
            }
          />
        ))}
        <ListRow label="Cost" detail={readout.cost?.note ?? readout.costNote ?? undefined} value={readout.cost ? `${money(readout.cost.value)}${readout.cost.estimated ? " est." : ""}` : "—"} />
        <ListRow label="Net revenue" detail={readout.netRevenue?.estimated ? "Revenue less the cost; an estimate while the cost is one." : "Revenue, confirmed and walk-in where entered, less the cost."} value={readout.netRevenue === null ? "—" : `${money(readout.netRevenue.value)}${readout.netRevenue.estimated ? " est." : ""}`} />
        <ListRow
          label="Target"
          detail={`${readout.target.sentence}. ${readout.target.note}`}
          value={
            <span className={readout.target.met === null ? "text-warn" : readout.target.met ? "text-accent-text" : "text-danger"}>
              {readout.target.met === null ? "Can't tell" : readout.target.met ? "Met" : "Missed"}
            </span>
          }
        />
      </div>
      {readout.suggestUnclear ? (
        <p className="mt-2 flex gap-2 text-footnote text-warn">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {readout.suggestUnclear}
        </p>
      ) : null}

      {tactic.verdict && !changing ? (
        <div className="mt-3 rounded-card bg-surface-2 px-3 py-2 text-subhead">
          <p>
            <span className="text-text-secondary">Verdict: </span>
            <span className={cn("font-medium", verdictTone)}>{VERDICTS[tactic.verdict]}</span>
            {tactic.verdictReason ? <span> · {tactic.verdictReason}</span> : null}
          </p>
          {tactic.resultNotes ? <p className="mt-1 text-footnote text-text-secondary">{tactic.resultNotes}</p> : null}
          <p className="mt-1 text-footnote text-text-tertiary">
            By {tactic.decidedBy ?? "an operator"}
            {tactic.decidedAt ? `, ${tactic.decidedAt}` : ""}.
            {canEdit ? (
              <button type="button" className="ml-2 text-accent-text hover:underline" onClick={() => setChanging(true)}>
                Change
              </button>
            ) : null}
          </p>
        </div>
      ) : canEdit ? (
        <VerdictForm tactic={tactic} suggestUnclear={readout.suggestUnclear !== null} onDone={() => setChanging(false)} />
      ) : (
        <p className="mt-3 text-footnote text-text-secondary">
          {termEnded ? "No verdict was recorded before the term ended, so none can be now: the readout stands as the record." : "No verdict yet. The chair records it here after the party."}
        </p>
      )}
    </div>
  );
}

function VerdictForm({ tactic, suggestUnclear, onDone }: { tactic: TacticView; suggestUnclear: boolean; onDone: () => void }) {
  const action = useAction();
  const [verdict, setVerdict] = React.useState<Verdict>(tactic.verdict ?? (suggestUnclear ? "UNCLEAR" : "WORKED"));
  const [reason, setReason] = React.useState(tactic.verdictReason ?? "");
  const [notes, setNotes] = React.useState(tactic.resultNotes ?? "");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void action.run(() => recordVerdict(tactic.id, { verdict, reason, resultNotes: notes }), { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 rounded-card bg-surface-2 px-3 py-3">
      <p className="text-footnote text-text-secondary">Record the verdict, with the reason in one line. It is kept with your name and the date.</p>
      {action.error ? (
        <p role="alert" className="text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      <Segmented
        label="Verdict"
        value={verdict}
        onChange={setVerdict}
        options={VERDICT_KEYS.map((key) => ({ value: key, label: VERDICTS[key] }))}
      />
      <label className={label}>
        Because
        <input className={field} value={reason} maxLength={200} required placeholder="One line: what the figures and the night said" onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className={label}>
        Notes, if any
        <textarea className={cn(field, "min-h-20 py-2")} value={notes} maxLength={1000} placeholder="What you would do differently next time" onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="min-h-11" disabled={action.pending}>
          Save the verdict
        </Button>
        {tactic.verdict ? (
          <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

type Draft = {
  type: TacticType;
  description: string;
  target: Target;
  cap: string;
  windowEndsAt: string;
  announcedOn: string;
  announcedVia: string;
  costPerUse: string;
  hypothesis: string;
  targetMetric: TargetMetric;
  targetKind: TargetKind;
  targetValue: string;
  baselineEventIds: string[];
};

function draftOf(existing: TacticView | null, defaults: TacticDefaults): Draft {
  if (!existing) {
    return {
      type: "FREE_ENTRY",
      description: "",
      target: "GIRLS",
      cap: "",
      windowEndsAt: "",
      announcedOn: "",
      announcedVia: "",
      costPerUse: defaults.girlsPrice === null ? "" : String(defaults.girlsPrice),
      hypothesis: "",
      targetMetric: "ratio",
      targetKind: "AT_LEAST",
      targetValue: "",
      baselineEventIds: defaults.baselineEventIds,
    };
  }
  return {
    type: existing.type,
    description: existing.description,
    target: existing.target,
    cap: existing.cap === null ? "" : String(existing.cap),
    windowEndsAt: existing.windowEndsAt ? houseTime(existing.windowEndsAt, "yyyy-MM-dd'T'HH:mm") : "",
    announcedOn: existing.announcedOn ?? "",
    announcedVia: existing.announcedVia ?? "",
    costPerUse: existing.costPerUse === null ? "" : String(existing.costPerUse),
    hypothesis: existing.hypothesis,
    targetMetric: existing.targetMetric,
    targetKind: existing.targetKind,
    targetValue: String(existing.targetValue),
    baselineEventIds: existing.baselineEventIds,
  };
}

/** The bet, as a form. The cost per use follows the type and target from the event's own tariff until the chair types one. */
function TacticSheet({
  eventId,
  open,
  onOpenChange,
  existing,
  locked,
  candidates,
  defaults,
}: {
  eventId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: TacticView | null;
  locked: boolean;
  candidates: BaselineCandidate[];
  defaults: TacticDefaults;
}) {
  const action = useAction();
  const [draft, setDraft] = React.useState<Draft>(() => draftOf(existing, defaults));
  const [costTouched, setCostTouched] = React.useState(existing !== null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const lockedBet = locked && existing !== null;
  const rules = [
    { appliesToField: "girls", unitPrice: defaults.girlsPrice ?? -1 },
    { appliesToField: "guys", unitPrice: defaults.guysPrice ?? -1 },
  ].filter((rule) => rule.unitPrice >= 0);

  function chooseType(type: TacticType, target: Target) {
    const cost = costTouched ? draft.costPerUse : (() => {
      const suggested = defaultCostPerUse(type, target, rules);
      return suggested === null ? "" : String(suggested);
    })();
    setDraft((current) => ({ ...current, type, target, costPerUse: cost }));
  }

  function toggleBaseline(id: string) {
    setDraft((current) => {
      const has = current.baselineEventIds.includes(id);
      if (!has && current.baselineEventIds.length >= BASELINE_MAX) return current;
      return { ...current, baselineEventIds: has ? current.baselineEventIds.filter((entry) => entry !== id) : [...current.baselineEventIds, id] };
    });
  }

  const numberOrNull = (value: string) => (value.trim() === "" ? null : Number(value));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    let windowEndsAt: string | null = null;
    if (draft.windowEndsAt) {
      const [date, time] = draft.windowEndsAt.split("T");
      const [y, m, d] = date.split("-").map(Number);
      const [hh, mm] = time.split(":").map(Number);
      windowEndsAt = fromHouseWallClock(y, m, d, hh, mm).toISOString();
    }
    const targetValue = numberOrNull(draft.targetValue);
    if (targetValue === null || !Number.isFinite(targetValue)) {
      action.setError("Give the target a figure.");
      return;
    }
    // Said here in plain words: Zod's own message for a NaN is not one a chair should read.
    const cap = numberOrNull(draft.cap);
    if (cap !== null && (!Number.isInteger(cap) || cap < 1)) {
      action.setError("The cap is a whole number of people, or blank.");
      return;
    }
    const costPerUse = numberOrNull(draft.costPerUse);
    if (costPerUse !== null && (!Number.isFinite(costPerUse) || costPerUse < 0)) {
      action.setError("The cost per use is a dollar figure, or blank.");
      return;
    }
    const input: BetInput = {
      eventId,
      type: draft.type,
      description: draft.description,
      target: draft.target,
      cap,
      windowEndsAt,
      announcedOn: draft.announcedOn || null,
      announcedVia: draft.announcedVia,
      costPerUse,
      hypothesis: draft.hypothesis,
      targetMetric: draft.targetMetric,
      targetKind: draft.targetKind,
      targetValue,
      baselineEventIds: draft.baselineEventIds,
    };
    void action.run(() => (existing ? updateTactic(existing.id, input) : createTactic(input)), { onSuccess: () => onOpenChange(false) });
  }

  const channelList = React.useId();

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? "Edit the tactic" : "Add a tactic"}
      description={
        lockedBet
          ? "Doors have opened: the hypothesis, target, baseline and cost per use are locked. The rest can be corrected."
          : "The bet, written down before doors: what you are trying, for whom, and what you expect it to do. It locks when doors open."
      }
    >
      <form onSubmit={submit} className="grid gap-4 px-4 pb-4">
        {action.error ? (
          <p role="alert" className="text-subhead text-danger">
            {action.error}
          </p>
        ) : null}

        <fieldset className={cn("grid gap-2", lockedBet && "opacity-50")} disabled={lockedBet}>
          <legend className="mb-1 text-footnote text-text-secondary">Type{lockedBet ? ", locked at doors" : ""}</legend>
          <div className="grid grid-cols-2 gap-2">
            {TACTIC_TYPE_KEYS.map((key) => (
              <label
                key={key}
                className={cn(
                  "flex min-h-11 items-center justify-center rounded-control border px-3 text-body has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-text",
                  lockedBet ? "cursor-default" : "cursor-pointer",
                  draft.type === key ? "border-accent bg-accent/15 text-text" : "border-hairline text-text-secondary",
                )}
              >
                <input type="radio" name="tactic-type" value={key} checked={draft.type === key} disabled={lockedBet} onChange={() => chooseType(key, draft.target)} className="sr-only" />
                {TACTIC_TYPES[key]}
              </label>
            ))}
          </div>
        </fieldset>

        <label className={label}>
          What, in a few words
          <input className={field} value={draft.description} required maxLength={200} placeholder="first 100 girls in free" onChange={(e) => set("description", e.target.value)} />
        </label>

        <div className={cn(label, lockedBet && "pointer-events-none opacity-50")} aria-disabled={lockedBet || undefined}>
          For{lockedBet ? ", locked at doors" : ""}
          <Segmented
            label="For"
            value={draft.target}
            onChange={(target) => {
              if (!lockedBet) chooseType(draft.type, target);
            }}
            options={TARGET_KEYS.map((key) => ({ value: key, label: TARGETS[key] }))}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            Cap, if any
            <input className={cn(field, "data")} inputMode="numeric" value={draft.cap} placeholder="100" onChange={(e) => set("cap", e.target.value)} />
          </label>
          <label className={label}>
            Window ends, house time
            <input type="datetime-local" className={cn(field, "data")} value={draft.windowEndsAt} onChange={(e) => set("windowEndsAt", e.target.value)} />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            Announced on
            <input type="date" className={cn(field, "data")} value={draft.announcedOn} onChange={(e) => set("announcedOn", e.target.value)} />
          </label>
          <label className={label}>
            Announced via
            <input className={field} list={channelList} value={draft.announcedVia} maxLength={60} placeholder="Instagram story" onChange={(e) => set("announcedVia", e.target.value)} />
            <datalist id={channelList}>
              {Object.values(CHANNELS).map((channel) => (
                <option key={channel.label} value={channel.label} />
              ))}
              <option value="Word of mouth" />
            </datalist>
          </label>
        </div>

        <label className={label}>
          Cost per use, from this event&apos;s tariff for a free entry
          <input
            className={cn(field, "data")}
            inputMode="decimal"
            value={draft.costPerUse}
            disabled={lockedBet}
            placeholder="0"
            onChange={(e) => {
              setCostTouched(true);
              set("costPerUse", e.target.value);
            }}
          />
        </label>

        <label className={label}>
          The hypothesis, one sentence
          <input className={field} value={draft.hypothesis} required maxLength={300} disabled={lockedBet} placeholder="Free entry before 11 brings the girls in early and lifts the ratio" onChange={(e) => set("hypothesis", e.target.value)} />
        </label>

        <div className="grid grid-cols-[1fr_auto] gap-3">
          <label className={label}>
            Target metric
            <select className={field} value={draft.targetMetric} disabled={lockedBet} onChange={(e) => set("targetMetric", e.target.value as TargetMetric)}>
              {TARGET_METRIC_KEYS.map((key) => (
                <option key={key} value={key}>
                  {TARGET_METRICS[key].label}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Value
            <input className={cn(field, "data w-28")} inputMode="decimal" value={draft.targetValue} required disabled={lockedBet} placeholder={draft.targetKind === "LIFT_PERCENT" ? "20" : "1.2"} onChange={(e) => set("targetValue", e.target.value)} />
          </label>
        </div>
        <div className={cn(label, lockedBet && "pointer-events-none opacity-50")} aria-disabled={lockedBet || undefined}>
          Measured as
          <Segmented
            label="Measured as"
            value={draft.targetKind}
            onChange={(kind) => {
              if (!lockedBet) set("targetKind", kind);
            }}
            options={TARGET_KIND_KEYS.map((key) => ({ value: key, label: key === "AT_LEAST" ? "At least" : "Lift on the baseline, %" }))}
          />
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-footnote text-text-secondary">
            Compared with {draft.baselineEventIds.length} of up to {BASELINE_MAX} completed events. The default is the last three of the same type.
          </legend>
          {candidates.length === 0 ? (
            <p className="text-footnote text-text-secondary">No completed event before this one to compare with.</p>
          ) : (
            candidates.map((candidate) => {
              const checked = draft.baselineEventIds.includes(candidate.id);
              return (
                <label key={candidate.id} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-3 text-body", checked ? "border-accent bg-accent/15" : "border-hairline text-text-secondary", lockedBet && "cursor-default opacity-60")}>
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={checked} disabled={lockedBet} onChange={() => toggleBaseline(candidate.id)} />
                  <span className="min-w-0 flex-1 truncate">{candidate.name}</span>
                  <span className="data shrink-0 text-footnote text-text-secondary">
                    {houseTime(`${candidate.date}T12:00:00`, "MMM yyyy")} · {candidate.type === "PARTY" ? "Party" : "Darty"}
                  </span>
                </label>
              );
            })
          )}
        </fieldset>

        <Button type="submit" className="min-h-11" disabled={action.pending}>
          {existing ? "Save" : "Record the tactic"}
        </Button>
      </form>
    </Sheet>
  );
}

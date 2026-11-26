"use client";

import { format, parseISO } from "date-fns";
import { Copy, FileDown, Plus, TriangleAlert, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { savePlanCalendar, savePlanSection, savePlanTargets, setInnovation } from "@/app/(app)/summer/actions";
import { Button } from "@/components/ui/button";
import { SelectRow } from "@/components/ui/select-row";
import { Sheet } from "@/components/ui/sheet";
import { buildPlanPdf } from "@/lib/plan-pdf";
import { planAsMessengerText, type PlanExportInput } from "@/lib/plan-export";
import type { PlanData } from "@/lib/plan";
import { PLAN_SECTIONS } from "@/lib/seed-data/summer-items";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn, haptic } from "@/lib/utils";

type Calendar = PlanData["calendar"];
type Targets = PlanData["targets"];

const input = "h-11 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary disabled:opacity-60";

type SaveStatus = { kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string };

/**
 * Saves after the typing stops, not on every key, then refreshes the page's
 * data so the Messenger text and the PDF follow the edit. Local state is kept
 * across the refresh, so nothing typed is lost.
 *
 * **A pending edit is never dropped.** Leaving the page — a tab, a link, the
 * app backgrounded — sends it at once rather than cancelling the timer, and a
 * failure shows the server's own reason, not a guess at the connection.
 */
function useAutosave<T>(value: T, save: (value: T) => Promise<unknown>, enabled: boolean) {
  const router = useRouter();
  const [state, setState] = React.useState<SaveStatus>({ kind: "idle" });
  const first = React.useRef(true);
  const saveRef = React.useRef(save);
  const pending = React.useRef<{ value: T } | null>(null);
  React.useEffect(() => {
    saveRef.current = save;
  });

  const flush = React.useCallback(
    async (quiet: boolean) => {
      const next = pending.current;
      if (!next) return;
      pending.current = null;
      if (!quiet) setState({ kind: "saving" });
      try {
        const result = (await saveRef.current(next.value)) as { ok: boolean; error?: string } | undefined;
        if (quiet) return;
        if (result && result.ok === false) setState({ kind: "error", message: result.error ?? "Not saved." });
        else {
          setState({ kind: "saved" });
          router.refresh();
        }
      } catch (error) {
        console.error("Autosave failed", error);
        if (!quiet) setState({ kind: "error", message: "Not saved — the connection may have dropped. Keep typing to retry." });
      }
    },
    [router],
  );

  React.useEffect(() => {
    if (first.current || !enabled) {
      first.current = false;
      return;
    }
    pending.current = { value };
    const timer = window.setTimeout(() => void flush(false), 900);
    return () => window.clearTimeout(timer);
  }, [value, enabled, flush]);

  // Leaving sends what is pending instead of losing it.
  React.useEffect(() => {
    const leave = () => void flush(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [flush]);
  return state;
}

function SaveState({ state }: { state: SaveStatus }) {
  if (state.kind === "idle") return null;
  return (
    <span aria-live="polite" className={cn("text-caption", state.kind === "error" ? "text-danger" : "text-text-tertiary")}>
      {state.kind === "error" ? state.message : state.kind === "saving" ? "Saving…" : "Saved"}
    </span>
  );
}

type Note = { id: string; metOn: string; notes: string; brotherName: string | null; role: string | null };

function Notes({ notes }: { notes: Note[] | undefined }) {
  if (!notes || notes.length === 0) return null;
  return (
    <div className="mt-3 rounded-md bg-surface-2/60 px-3 py-2">
      <p className="section-header">From the meetings</p>
      <ul className="mt-1 divide-y divide-hairline">
        {notes.map((note) => (
          <li key={note.id} className="py-2">
            <p className="data text-caption text-text-secondary">
              {format(parseISO(note.metOn), "d MMM yyyy")} · {note.brotherName ? `Br. ${note.brotherName}` : note.role}
            </p>
            <p className="mt-0.5 text-subhead whitespace-pre-line">{note.notes}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TextSection({
  termId,
  sectionKey,
  title,
  initial,
  html,
  editable,
  placeholder,
}: {
  termId: string;
  sectionKey: string;
  title: string;
  initial: string;
  html: string | undefined;
  editable: boolean;
  placeholder: string;
}) {
  const [text, setText] = React.useState(initial);
  const state = useAutosave(text, (value) => savePlanSection(termId, sectionKey, value), editable);
  if (!editable) {
    return html && initial.trim() ? (
      <div className="reference-body" dangerouslySetInnerHTML={{ __html: html }} />
    ) : (
      <p className="text-subhead text-text-tertiary">Nothing written.</p>
    );
  }
  return (
    <>
      <textarea
        aria-label={title}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={Math.min(14, Math.max(4, text.split("\n").length + 1))}
        placeholder={placeholder}
        className="w-full rounded-md bg-surface-2 px-3 py-2.5 text-body placeholder:text-text-tertiary"
      />
      <div className="mt-1 flex justify-between gap-3 text-caption text-text-tertiary">
        <span>Light markdown: **bold**, - for a list.</span>
        <SaveState state={state} />
      </div>
    </>
  );
}

type Repeatable = { name: string; theme: string; type: "PARTY" | "DARTY"; max: number };

function CalendarSection({
  termId,
  initial,
  editable,
  isPast,
  repeatables,
}: {
  termId: string;
  initial: Calendar;
  editable: boolean;
  isPast: boolean;
  /** Slots the Manual gives as a range, "2-3 …": one more at a time, up to its top. */
  repeatables: Repeatable[];
}) {
  const [rows, setRows] = React.useState(initial);
  const state = useAutosave(
    rows,
    (value) =>
      savePlanCalendar(
        termId,
        value.map((row) => ({
          slot: row.slot,
          date: row.date,
          theme: row.theme,
          themeFixed: row.themeFixed,
          floors: row.floors,
          type: row.type,
          eventId: null,
        })),
      ),
    editable,
  );
  const patch = (index: number, change: Partial<Calendar[number]>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));

  return (
    <>
      <ol className="list-card overflow-hidden rounded-card bg-surface">
        {rows.map((row, index) => (
          <li key={index} className="px-4 py-3">
            {editable ? (
              <div className="grid gap-2 lg:grid-cols-[minmax(11.5rem,1.3fr)_9.5rem_minmax(0,1.2fr)_auto_auto_auto] lg:items-center">
                <input aria-label="Slot" value={row.slot} onChange={(e) => patch(index, { slot: e.target.value })} className={input} />
                <input aria-label={`${row.slot} date`} type="date" value={row.date ?? ""} onChange={(e) => patch(index, { date: e.target.value || null })} className={input} />
                <input aria-label={`${row.slot} theme`} value={row.theme} onChange={(e) => patch(index, { theme: e.target.value })} className={input} />
                <label className="flex min-h-11 items-center gap-2 text-subhead text-text-secondary">
                  <input type="checkbox" checked={row.themeFixed} onChange={(e) => patch(index, { themeFixed: e.target.checked })} className="size-5 accent-[var(--accent)]" />
                  Fixed theme
                </label>
                <select
                  aria-label={`${row.slot} floors`}
                  value={row.floors}
                  onChange={(e) => patch(index, { floors: e.target.value as "ONE" | "TWO" })}
                  className="h-11 rounded-md bg-surface-2 px-3 text-body"
                >
                  <option value="TWO">Two floors</option>
                  <option value="ONE">One floor</option>
                </select>
                <button
                  type="button"
                  aria-label={`Remove ${row.slot}`}
                  onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                  className="flex size-11 items-center justify-center rounded-md text-text-tertiary hover:text-text"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <p className="text-body">
                  {row.slot}
                  <span className="text-text-secondary">
                    {row.theme ? ` · ${row.theme}` : ""}
                    {row.themeFixed ? "" : " (rotating)"}
                  </span>
                </p>
                <p className="data text-subhead text-text-secondary">
                  {row.date ? format(parseISO(row.date), "EEE d MMM") : "No date"} · {row.floors === "ONE" ? "one floor" : "two floors"}
                </p>
              </div>
            )}
            {row.event ? (
              <p className="mt-1 text-footnote text-text-secondary">
                {isPast ? "Held as " : "Event created: "}
                <span className="text-text">{row.event.name}</span>, {format(parseISO(row.event.date), "d MMM")}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      {editable ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {repeatables.map((kind) => {
            const held = rows.filter((row) => row.slot.startsWith(`${kind.name} `)).length;
            if (held >= kind.max) return null;
            return (
              <Button
                key={kind.name}
                variant="secondary"
                size="sm"
                className="min-h-11"
                onClick={() =>
                  setRows((current) => [
                    { slot: `${kind.name} ${held + 1}`, date: null, theme: kind.theme, themeFixed: false, floors: "TWO", type: kind.type, eventId: null, event: null },
                    ...current,
                  ])
                }
              >
                <Plus className="size-4" aria-hidden />
                Another {kind.name}
              </Button>
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() =>
              setRows((current) => [...current, { slot: "New slot", date: null, theme: "", themeFixed: false, floors: "TWO", type: "PARTY", eventId: null, event: null }])
            }
          >
            Add a slot
          </Button>
          <SaveState state={state} />
        </div>
      ) : null}
    </>
  );
}

function Innovations({
  items,
  roster,
  events,
  editable,
}: {
  items: PlanData["innovations"];
  roster: { id: string; name: string }[];
  events: PlanData["events"];
  editable: boolean;
}) {
  const save = useAction();
  if (items.length === 0) {
    return (
      <p className="text-subhead text-text-secondary">
        Nothing adopted yet.{" "}
        <Link href={"/summer/ideas" as Route} className="inline-flex min-h-11 items-center text-accent-text hover:underline">
          Adopt ideas from the board
        </Link>
      </p>
    );
  }
  const spectacle = items.filter((idea) => idea.kind === "SPECTACLE").length;
  const system = items.filter((idea) => idea.kind === "SYSTEM").length;
  const lopsided =
    items.length >= 2 && (spectacle === 0 || system === 0)
      ? spectacle === 0
        ? "All system. For every automation that makes a party run better, the Footprints advice asks for an innovation that makes it look better."
        : "All spectacle. Spectacle without systems collapses at 350 guests: pair each with an automation that makes the night run better."
      : null;
  return (
    <>
      <p className="data mb-2 text-footnote text-text-secondary">
        {spectacle} spectacle · {system} system
      </p>
      {lopsided ? (
        <p className="mb-3 flex gap-2 rounded-md bg-warn/10 px-3 py-2 text-subhead">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          {lopsided}
        </p>
      ) : null}
      {save.error ? <p className="mb-2 text-footnote text-danger">{save.error}</p> : null}
      <ul className="list-card overflow-hidden rounded-card bg-surface">
        {items.map((idea) => (
          <li key={idea.key} className="px-4 py-3">
            <p className="text-body">
              {idea.title}
              <span className="text-subhead text-text-secondary">
                {" "}
                · {idea.kind === "SPECTACLE" ? "spectacle" : idea.kind === "SYSTEM" ? "system" : "untagged"}
              </span>
            </p>
            <div className="-mx-4 grid lg:grid-cols-2">
              <SelectRow
                label="Owner"
                value={idea.ownerBrotherId ?? ""}
                disabled={!editable}
                onChange={(value) => save.run(() => setInnovation(idea.key, { ownerBrotherId: value || null, targetEventId: idea.targetEventId }))}
                options={[{ value: "", label: "Unassigned" }, ...roster.map((b) => ({ value: b.id, label: b.name }))]}
              />
              <SelectRow
                label="For"
                value={idea.targetEventId ?? ""}
                disabled={!editable}
                onChange={(value) => save.run(() => setInnovation(idea.key, { ownerBrotherId: idea.ownerBrotherId, targetEventId: value || null }))}
                options={[{ value: "", label: events.length === 0 ? "No events yet" : "Any event" }, ...events.map((ev) => ({ value: ev.id, label: ev.name }))]}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function TargetsSection({
  termId,
  initial,
  editable,
  isPast,
  previousLabel,
  basis,
}: {
  termId: string;
  initial: Targets;
  editable: boolean;
  isPast: boolean;
  previousLabel: string | null;
  basis: string | null;
}) {
  const [rows, setRows] = React.useState(initial);
  const state = useAutosave(
    rows,
    (value) => savePlanTargets(termId, value.map(({ metric, target, custom }) => ({ metric, target, custom }))),
    editable,
  );
  const patch = (index: number, change: Partial<Targets[number]>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));
  return (
    <>
      <ul className="list-card overflow-hidden rounded-card bg-surface">
        {rows.map((row, index) => (
          <li key={index} className="grid gap-2 px-4 py-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center">
            {row.custom && editable ? (
              <input aria-label="Metric" value={row.metric} onChange={(e) => patch(index, { metric: e.target.value })} className={input} />
            ) : (
              <p className="text-body">{row.metric}</p>
            )}
            <p className="data text-subhead text-text-secondary">
              {previousLabel ? `${previousLabel}: ` : "Baseline: "}
              {row.baseline ?? "—"}
            </p>
            {editable ? (
              <input aria-label={`${row.metric} target`} value={row.target} onChange={(e) => patch(index, { target: e.target.value })} placeholder="Target" className={input} />
            ) : (
              <p className="data text-subhead">
                Target {row.target || "—"}
                {isPast ? <span className="text-text-secondary"> · result {row.actual ?? "—"}</span> : null}
              </p>
            )}
            {editable && row.custom ? (
              <button
                type="button"
                aria-label={`Remove ${row.metric}`}
                onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                className="flex size-11 items-center justify-center rounded-md text-text-tertiary hover:text-text"
              >
                <X className="size-4" aria-hidden />
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {editable ? (
          <Button variant="ghost" size="sm" className="min-h-11" onClick={() => setRows((current) => [...current, { metric: "", target: "", custom: true, baseline: null, actual: null }])}>
            <Plus className="size-4" aria-hidden />
            Another target
          </Button>
        ) : null}
        <span className="text-caption text-text-tertiary">
          {basis ? `Baselines from ${previousLabel}, ${basis}.` : "No baseline: the previous term has no clean events."}
        </span>
        {editable ? <SaveState state={state} /> : null}
      </div>
    </>
  );
}

export function PlanEditor({
  termId,
  termLabel,
  chair,
  previousLabel,
  isPast,
  editable,
  plan,
  rendered,
  roster,
  brainstorm,
  repeatables,
}: {
  repeatables: Repeatable[];
  /** The brainstorm export, for the active term only. */
  brainstorm?: React.ReactNode;
  termId: string;
  termLabel: string;
  chair: string | null;
  previousLabel: string | null;
  isPast: boolean;
  editable: boolean;
  plan: PlanData;
  rendered: Record<string, string>;
  roster: { id: string; name: string }[];
}) {
  const [sharing, setSharing] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const exportInput: PlanExportInput = {
    termLabel,
    chair,
    sections: plan.sections,
    calendar: plan.calendar,
    innovations: plan.innovations.map((idea) => ({
      title: idea.title,
      kind: idea.kind,
      owner: roster.find((b) => b.id === idea.ownerBrotherId)?.name ?? null,
      event: plan.events.find((ev) => ev.id === idea.targetEventId)?.name ?? null,
    })),
    targets: plan.targets,
  };
  const text = planAsMessengerText(exportInput);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      haptic();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Refused: the selectable text below is the fallback.
    }
  }

  const [pdfError, setPdfError] = React.useState<string | null>(null);
  async function pdf() {
    setPdfError(null);
    try {
      const blob = await buildPlanPdf(exportInput);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `social-plan-${termLabel}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      // Usually a stale script after a deploy, in an app left open for days.
      console.error("Plan PDF failed", error);
      setPdfError("The PDF could not be made. Reload the page and try again.");
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3 px-4 lg:px-0">
        <p className="min-w-0 basis-full text-footnote text-text-secondary lg:flex-1 lg:basis-auto">
          {plan.updatedAt
            ? `Last edited ${houseTime(plan.updatedAt, "d MMM 'at' h:mm a")}${plan.updatedBy ? ` by ${plan.updatedBy}` : ""}.`
            : editable
              ? "Not started. Everything saves as you type."
              : "No plan was written for this term."}
          {isPast ? " Read-only: set it beside what happened." : ""}
        </p>
        {brainstorm}
        <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setSharing(true)}>
          <Copy className="size-4" aria-hidden />
          For Messenger
        </Button>
        <Button variant="secondary" size="sm" className="min-h-11" onClick={() => void pdf()}>
          <FileDown className="size-4" aria-hidden />
          PDF
        </Button>
      </div>
      {pdfError ? (
        <p role="alert" className="-mt-4 mb-6 px-4 text-footnote text-danger lg:px-0">
          {pdfError}
        </p>
      ) : null}

      <div className="space-y-10 lg:max-w-4xl">
        {PLAN_SECTIONS.map((section, index) => (
          <section key={section.key} id={section.key} className="scroll-mt-24 px-4 lg:px-0">
            <h2 className="section-header">
              <span className="data mr-2 text-text-tertiary">{String(index + 1).padStart(2, "0")}</span>
              {section.title}
            </h2>
            <p className="mt-1 mb-3 text-footnote text-text-secondary">{section.prompt}</p>
            {section.key === "calendar" ? (
              <CalendarSection termId={termId} initial={plan.calendar} editable={editable} isPast={isPast} repeatables={repeatables} />
            ) : section.key === "innovations" ? (
              <Innovations items={plan.innovations} roster={roster} events={plan.events} editable={editable} />
            ) : section.key === "targets" ? (
              <TargetsSection
                termId={termId}
                initial={plan.targets}
                editable={editable}
                isPast={isPast}
                previousLabel={previousLabel}
                basis={plan.baselineBasis}
              />
            ) : (
              <TextSection
                termId={termId}
                sectionKey={section.key}
                title={section.title}
                initial={plan.sections[section.key] ?? ""}
                html={rendered[section.key]}
                editable={editable}
                placeholder={section.prompt}
              />
            )}
            <Notes notes={plan.notes[section.key]} />
          </section>
        ))}
      </div>

      <Sheet open={sharing} onOpenChange={setSharing} title="The plan, for Messenger" description="Plain text: Messenger strips formatting.">
        <div className="px-4 pb-6">
          <Button size="lg" onClick={() => void copy()}>
            {copied ? "Copied" : "Copy"}
          </Button>
          <pre className="data mt-4 max-h-[50vh] overflow-auto rounded-md bg-surface-2 p-3 text-footnote whitespace-pre-wrap select-all">{text}</pre>
        </div>
      </Sheet>
    </>
  );
}

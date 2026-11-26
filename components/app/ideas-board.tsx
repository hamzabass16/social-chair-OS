"use client";

import { Check, Plus, SlidersHorizontal, TriangleAlert } from "lucide-react";
import * as React from "react";

import { addIdea, addIdeaArea, adoptIdea, confirmAllTags, confirmTags, settleIdea, updateIdea } from "@/app/(app)/summer/actions";
import { Button } from "@/components/ui/button";
import { ListButtonRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { SelectRow } from "@/components/ui/select-row";
import { Sheet } from "@/components/ui/sheet";
import type { IdeaArea } from "@/lib/seed-data/idea-seed";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Status = "OPEN" | "PLANNED" | "IN_PROGRESS" | "DONE" | "DROPPED";
type Kind = "SPECTACLE" | "SYSTEM";

export type BoardIdeaView = {
  key: string;
  source: "MANUAL" | "APP";
  title: string;
  description: string | null;
  chair: string | null;
  chairClass: string | null;
  reign: string | null;
  status: Status;
  kind: Kind | null;
  areas: IdeaArea[];
  note: string | null;
  plannedTerm: string | null;
  doneTerm: string | null;
  inManual: boolean;
  needsMatch: boolean;
  /** For an idea that left the Manual: Done pre-selected when it now sits in its chair's Footprint cell. */
  suggested: "DONE" | null;
  /** The term a Done would credit, from the chair's reign. */
  creditTerm: string | null;
  /** The kind and areas are the app's suggestion, not yet confirmed by a person. */
  tagsSuggested: boolean;
  /** What became of it once it left the Manual, who said so and when. */
  settled: { as: string; by: string | null; at: string; reason: string | null } | null;
};

/** An entry in a chair's Unfinished cell the reader could not make an idea of: shown, never skipped. */
type Unreadable = { chair: string; text: string };

type Chair = { name: string; chairClass: string | null; reign: string | null; missing?: boolean };

const STATUS_LABEL: Record<Status, string> = {
  OPEN: "Open",
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  DONE: "Done",
  DROPPED: "Dropped",
};
const KIND_LABEL: Record<Kind, string> = { SPECTACLE: "Spectacle", SYSTEM: "System" };

/** The Manual's reign — a list of academic years — as one span: first year to last. */
function span(reign: string | null) {
  const years = (reign ?? "").match(/\d{4}/g);
  if (!years || years.length === 0) return reign ?? "";
  const first = years[0];
  const last = years[years.length - 1];
  return first === last ? first : `${first}–${last.slice(2)}`;
}

const bare = (name: string | null) => (name ?? "").replace(/^Br\.\s*/, "");

function StatusMark({ status, term }: { status: Status; term: string | null }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-caption font-medium",
        status === "DONE" && "bg-ok/15 text-ok",
        (status === "PLANNED" || status === "IN_PROGRESS") && "bg-accent/20 text-accent-text",
        (status === "OPEN" || status === "DROPPED") && "bg-surface-2 text-text-secondary",
      )}
    >
      {status === "DONE" ? <Check className="size-3" aria-hidden /> : null}
      {STATUS_LABEL[status]}
      {term && (status === "DONE" || status === "PLANNED" || status === "IN_PROGRESS") ? ` · ${term}` : ""}
    </span>
  );
}

type Filters = { chair: string | null; area: IdeaArea | null; kind: Kind | "UNTAGGED" | null; status: Status | null };

export function IdeasBoard({
  ideas,
  chairs,
  canEdit,
  activeTermLabel,
  problem,
  generator,
  unreadable,
  freshness,
  areaNames,
}: {
  /** The chair's list of areas, in order: data, extended from the edit form. */
  areaNames: string[];
  /** Entries the reader could not make an idea of. */
  unreadable: Unreadable[];
  /** The Manual check and Sync now, at the top of the board. */
  freshness?: React.ReactNode;
  /** The pair generator, set between the chain and the cards. */
  generator?: React.ReactNode;
  ideas: BoardIdeaView[];
  chairs: Chair[];
  canEdit: boolean;
  activeTermLabel: string | null;
  problem: string | null;
}) {
  const [filters, setFilters] = React.useState<Filters>({ chair: null, area: null, kind: null, status: null });
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<BoardIdeaView | "new" | null>(null);
  const [matching, setMatching] = React.useState<BoardIdeaView | null>(null);
  const adopt = useAction();

  const flagged = ideas.filter((idea) => idea.needsMatch);
  // Suggested tags waiting for a person, counted by the chair whose Footprints brought them, whatever their status.
  const suggestedByChair = [
    ...ideas
      .filter((idea) => idea.tagsSuggested)
      .reduce((counts, idea) => counts.set(idea.chair ?? "a chair", (counts.get(idea.chair ?? "a chair") ?? 0) + 1), new Map<string, number>()),
  ];
  // The chairs whose ideas are new are the last two in the chain; a decade of earlier chairs' suggestions folds away.
  const recentChairs = new Set(chairs.slice(-2).map((chair) => chair.name));
  const recentSuggested = suggestedByChair.filter(([chair]) => recentChairs.has(chair) || chairs.length === 0);
  const olderSuggested = suggestedByChair.filter(([chair]) => !recentChairs.has(chair) && chairs.length > 0);
  const shown = ideas.filter(
    (idea) =>
      !idea.needsMatch &&
      (!filters.chair || idea.chair === filters.chair) &&
      (!filters.area || idea.areas.includes(filters.area)) &&
      (!filters.kind || (filters.kind === "UNTAGGED" ? idea.kind === null : idea.kind === filters.kind)) &&
      (!filters.status || idea.status === filters.status),
  );
  const live = ideas.filter((idea) => idea.status !== "DONE" && idea.status !== "DROPPED");
  const spectacle = live.filter((idea) => idea.kind === "SPECTACLE").length;
  const system = live.filter((idea) => idea.kind === "SYSTEM").length;
  const untagged = ideas.filter((idea) => idea.kind === null).length;
  const active = Object.values(filters).filter(Boolean).length;

  const set = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));

  const rail = (
    <>
      <ListSection header="Kind">
        {([null, "SPECTACLE", "SYSTEM", "UNTAGGED"] as const).map((kind) => (
          <ListButtonRow
            key={kind ?? "all"}
            label={kind === null ? "All" : kind === "UNTAGGED" ? "Untagged" : KIND_LABEL[kind]}
            selected={filters.kind === kind}
            onClick={() => set({ kind })}
          />
        ))}
      </ListSection>
      <ListSection header="Status">
        {([null, "OPEN", "PLANNED", "IN_PROGRESS", "DONE", "DROPPED"] as const).map((status) => (
          <ListButtonRow
            key={status ?? "all"}
            label={status === null ? "All" : STATUS_LABEL[status]}
            value={status === null ? undefined : String(ideas.filter((idea) => idea.status === status).length)}
            selected={filters.status === status}
            onClick={() => set({ status })}
          />
        ))}
      </ListSection>
      <ListSection header="Area">
        <ListButtonRow label="All" selected={filters.area === null} onClick={() => set({ area: null })} />
        {areaNames.filter((area) => ideas.some((idea) => idea.areas.includes(area))).map((area) => (
          <ListButtonRow
            key={area}
            label={area[0].toUpperCase() + area.slice(1)}
            value={String(ideas.filter((idea) => idea.areas.includes(area)).length)}
            selected={filters.area === area}
            onClick={() => set({ area })}
          />
        ))}
      </ListSection>
    </>
  );

  return (
    <>
      {freshness}
      {problem ? (
        <p className="mb-6 flex gap-2 rounded-card bg-warn/10 px-4 py-3 text-subhead text-text">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          {problem} The board shows its last good state.
        </p>
      ) : null}

      {suggestedByChair.length > 0 ? (
        <div className="mb-6 grid gap-2 rounded-card bg-surface px-4 py-3 text-subhead text-text">
          <p>Tags marked Suggested are the app&apos;s, not a person&apos;s. Check each card: confirm it, or edit it. When a chair&apos;s are all right, confirm them together.</p>
          {recentSuggested.map(([chair, count]) => (
            <ConfirmAll key={chair} chair={chair} count={count} canEdit={canEdit} />
          ))}
          {olderSuggested.length > 0 ? (
            <details className="text-footnote text-text-secondary">
              <summary className="min-h-11 cursor-pointer list-none py-2 text-subhead text-accent-text">
                {olderSuggested.reduce((n, [, count]) => n + count, 0)} more from {olderSuggested.length} earlier chair{olderSuggested.length === 1 ? "" : "s"}
              </summary>
              <div className="grid gap-2 pb-1">
                {olderSuggested.map(([chair, count]) => (
                  <ConfirmAll key={chair} chair={chair} count={count} canEdit={canEdit} />
                ))}
              </div>
            </details>
          ) : null}
        </div>
      ) : null}

      {unreadable.length > 0 ? (
        <ListSection header="Couldn't read these entries" footer="Each is text in a chair's Unfinished Projects that has no bold title the app can read. Give it one in the Manual, ending in a colon or a full stop, and it joins the board.">
          {unreadable.map((entry, index) => (
            <div key={index} className="px-4 py-3">
              <p className="text-footnote text-text-secondary">{bare(entry.chair)}</p>
              <p className="text-subhead">{entry.text}</p>
            </div>
          ))}
        </ListSection>
      ) : null}

      {/* The chain: every chair who kept this role, in order. */}
      <nav aria-label="Social Chairs" className="mb-8">
        <h2 className="section-header mb-3 px-4 lg:px-0">The chain</h2>
        <ol className="flex items-center overflow-x-auto px-4 pb-2 lg:px-0">
          {chairs.map((chair, index) => {
            const theirs = ideas.filter((idea) => idea.chair === chair.name);
            const selected = filters.chair === chair.name;
            return (
              <li key={chair.name} className="flex shrink-0 items-center">
                {/* The link between one chair and the next. */}
                {index > 0 ? <span aria-hidden className="h-px w-6 bg-text-tertiary" /> : null}
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => set({ chair: selected ? null : chair.name })}
                  className={cn(
                    "min-h-11 min-w-44 rounded-card border bg-surface px-4 py-3 text-left transition-colors",
                    selected ? "border-accent" : "border-hairline hover:border-text-tertiary",
                  )}
                >
                  <span className="block font-condensed text-title-3 font-semibold tracking-wide">{bare(chair.name)}</span>
                  <span className="data block text-footnote text-text-secondary">
                    {[chair.chairClass, span(chair.reign)].filter(Boolean).join(" · ")}
                  </span>
                  <span className="mt-1 block text-footnote text-text-secondary">
                    {theirs.length === 0
                      ? "His row is still to be written"
                      : `${theirs.length} idea${theirs.length === 1 ? "" : "s"} · ${theirs.filter((i) => i.status === "DONE").length} done`}
                  </span>
                  {chair.missing ? <span className="mt-1 block text-footnote text-warn">Row not in the Footprints table: see Sync review</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {generator}

      {flagged.length > 0 ? (
        <ListSection
          header="No longer in the Manual"
          footer="Each was in a chair's Unfinished Projects and is not any more. Say what became of it: done, renamed, or dropped. It stays here until someone does."
        >
          {flagged.map((idea) => (
            <div key={idea.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-body">{idea.title}</p>
                <p className="text-footnote text-text-secondary">
                  {STATUS_LABEL[idea.status]} · {bare(idea.chair)}
                </p>
              </div>
              {canEdit ? (
                <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setMatching(idea)}>
                  What became of it?
                </Button>
              ) : null}
            </div>
          ))}
        </ListSection>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-3 px-4 lg:px-0">
        <p className="data w-full text-footnote text-text-secondary sm:w-auto sm:min-w-0 sm:flex-1">
          {shown.length} of {ideas.length - flagged.length} · open or planned: {spectacle} spectacle, {system} system
          {untagged > 0 ? ` · ${untagged} untagged` : ""}
        </p>
        <Button variant="secondary" size="sm" className="min-h-11 lg:hidden" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-4" aria-hidden />
          Filters{active > 0 ? ` · ${active}` : ""}
        </Button>
        {canEdit ? (
          <Button size="sm" className="min-h-11" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            Add idea
          </Button>
        ) : null}
      </div>

      {adopt.error ? <p className="mb-3 px-4 text-footnote text-danger">{adopt.error}</p> : null}

      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
        <aside className="hidden lg:block">{rail}</aside>

        {shown.length === 0 ? (
          <div className="rounded-card bg-surface px-4 py-8 text-center text-subhead text-text-secondary">
            No idea matches these filters.{" "}
            <button type="button" className="min-h-11 text-accent-text hover:underline" onClick={() => setFilters({ chair: null, area: null, kind: null, status: null })}>
              Clear them
            </button>
          </div>
        ) : (
          <ul className="grid gap-3 px-4 sm:grid-cols-2 lg:px-0 2xl:grid-cols-3">
            {shown.map((idea) => (
              <li key={idea.key}>
                <article className="flex h-full flex-col rounded-card bg-surface p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusMark status={idea.status} term={idea.status === "DONE" ? idea.doneTerm : idea.plannedTerm} />
                    <TagLine idea={idea} canEdit={canEdit} />
                  </div>
                  <h3 className="mt-3 text-title-3 font-semibold text-balance">{idea.title}</h3>
                  {idea.settled ? (
                    <p className="mt-1 text-footnote text-text-secondary">
                      {idea.settled.as === "DONE" ? "Marked done" : "Dropped"} after it left the Manual
                      {idea.settled.by ? `, by ${idea.settled.by}` : ""}, {houseTime(idea.settled.at, "d MMM yyyy")}
                      {idea.settled.reason ? `: ${idea.settled.reason}` : "."}
                    </p>
                  ) : null}
                  {idea.description ? (
                    <p className="mt-1.5 text-subhead text-pretty text-text-secondary">{idea.description}</p>
                  ) : null}
                  {idea.note ? <p className="mt-2 text-footnote text-text-secondary">Note: {idea.note}</p> : null}
                  <div className="mt-auto pt-4">
                    {idea.areas.length > 0 ? (
                      <p className="mb-2 flex flex-wrap gap-1.5">
                        {idea.areas.map((area) => (
                          <span key={area} className="rounded-md bg-surface-2 px-2 py-0.5 text-caption text-text-secondary">
                            {area}
                          </span>
                        ))}
                      </p>
                    ) : null}
                    <p className="text-footnote text-text-secondary">
                      {idea.source === "APP" ? "Added by " : "From "}
                      {idea.chair ? bare(idea.chair) : "the chair"}
                      {idea.reign ? `, ${span(idea.reign)}` : ""}
                    </p>
                    {canEdit ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {idea.status !== "DONE" && !(idea.status === "PLANNED" && idea.plannedTerm === activeTermLabel) && activeTermLabel ? (
                          <Button
                            size="sm"
                            className="min-h-11"
                            loading={adopt.pending}
                            onClick={() => adopt.run(() => adoptIdea(idea.key))}
                          >
                            Adopt for {activeTermLabel}
                          </Button>
                        ) : null}
                        <Button variant="ghost" size="sm" className="min-h-11" onClick={() => setEditing(idea)}>
                          Edit
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen} title="Filters">
        <div className="px-4 pb-6">{rail}</div>
      </Sheet>

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === "new" ? "Add an idea" : "Edit idea"}
        description={
          editing === "new"
            ? "Yours until you write it into your Footprints row at handover."
            : editing?.source === "MANUAL"
              ? "The title and description come from the Manual; edit them there."
              : undefined
        }
      >
        {editing ? (
          <IdeaForm key={editing === "new" ? "new" : editing.key} idea={editing === "new" ? null : editing} onDone={() => setEditing(null)} areaNames={areaNames} />
        ) : null}
      </Sheet>

      <Sheet
        open={matching !== null}
        onOpenChange={(open) => !open && setMatching(null)}
        title="What became of it?"
        description={matching ? `"${matching.title}" is no longer in the Manual.` : undefined}
      >
        {matching ? (
          <SettleForm
            idea={matching}
            candidates={ideas.filter((idea) => idea.source === "MANUAL" && idea.inManual && idea.key !== matching.key)}
            onDone={() => setMatching(null)}
          />
        ) : null}
      </Sheet>
    </>
  );
}

/** One chair's suggested tags, confirmed together: each recorded with who and when, as if one by one. */
function ConfirmAll({ chair, count, canEdit }: { chair: string; count: number; canEdit: boolean }) {
  const confirm = useAction();
  const ideasFrom = `${count} idea${count === 1 ? "" : "s"} from ${chair}'s Footprints`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{ideasFrom}: tags suggested.</span>
      {canEdit && chair !== "a chair" ? (
        <Button variant="secondary" size="sm" className="min-h-11" loading={confirm.pending} onClick={() => confirm.run(() => confirmAllTags(chair))}>
          <Check className="size-4" aria-hidden />
          Confirm all {count}
        </Button>
      ) : null}
      {confirm.error ? <span role="alert" className="text-danger">{confirm.error}</span> : null}
    </div>
  );
}

/** The tags on a card: marked suggested until a person confirms them, with one-click confirm. */
function TagLine({ idea, canEdit }: { idea: BoardIdeaView; canEdit: boolean }) {
  const confirm = useAction();
  // The areas show as chips on the card; here, the kind, and whether a person has confirmed the tags.
  const tags = idea.kind ? KIND_LABEL[idea.kind] : "Untagged";
  return (
    <span className="flex flex-wrap items-center gap-2 text-caption text-text-secondary">
      {idea.tagsSuggested ? <span className="rounded-sm border border-hairline px-1.5 py-0.5 text-text">Suggested</span> : null}
      <span>{tags}</span>
      {idea.tagsSuggested && canEdit ? (
        <Button variant="ghost" size="sm" className="min-h-11" loading={confirm.pending} onClick={() => confirm.run(() => confirmTags(idea.key))}>
          <Check className="size-4" aria-hidden />
          Confirm
        </Button>
      ) : null}
      {confirm.error ? <span role="alert" className="text-danger">{confirm.error}</span> : null}
    </span>
  );
}

function AreaPicker({ value, onChange, options }: { value: IdeaArea[]; onChange: (next: IdeaArea[]) => void; options: string[] }) {
  const [adding, setAdding] = React.useState("");
  const add = useAction();
  return (
    <fieldset>
      <legend className="text-body">Areas</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((area) => {
          const on = value.includes(area);
          return (
            <button
              key={area}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((a) => a !== area) : [...value, area])}
              className={cn(
                "min-h-11 rounded-md border px-3 text-subhead transition-colors",
                on ? "border-accent bg-accent/20 text-text" : "border-hairline text-text-secondary hover:border-text-tertiary",
              )}
            >
              {area}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <label htmlFor="new-area" className="sr-only">A new area</label>
        <input id="new-area" value={adding} onChange={(e) => setAdding(e.target.value)} maxLength={30} placeholder="A new area" className="h-11 min-w-0 flex-1 rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary" />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-11"
          disabled={adding.trim().length < 2}
          loading={add.pending}
          onClick={() => {
            const name = adding.trim().toLowerCase();
            void add.run(() => addIdeaArea(name), {
              onSuccess: () => {
                setAdding("");
                onChange([...value, name]);
              },
            });
          }}
        >
          Add area
        </Button>
      </div>
      {add.error ? <p role="alert" className="mt-1 text-footnote text-danger">{add.error}</p> : null}
    </fieldset>
  );
}

const field = "mt-2 w-full rounded-md bg-surface-2 px-3 text-body placeholder:text-text-secondary";

function IdeaForm({ idea, onDone, areaNames }: { idea: BoardIdeaView | null; onDone: () => void; areaNames: string[] }) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [status, setStatus] = React.useState<Status>(idea?.status ?? "OPEN");
  const [kind, setKind] = React.useState<Kind | "">(idea?.kind ?? "");
  const [areas, setAreas] = React.useState<IdeaArea[]>(idea?.areas ?? []);
  const [note, setNote] = React.useState(idea?.note ?? "");
  const save = useAction();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const tags = { kind: kind || null, areas };
    void save.run(
      () =>
        idea
          ? updateIdea({ key: idea.key, status, note: note.trim() || null, ...tags })
          : addIdea({ title, description: description.trim() || null, ...tags }),
      { onSuccess: onDone },
    );
  }

  return (
    <form onSubmit={submit} className="px-4 pb-6">
      {idea ? (
        <p className="mb-4 text-body font-medium">{idea.title}</p>
      ) : (
        <>
          <label htmlFor="idea-title" className="block text-body">Title</label>
          <input id="idea-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={cn(field, "h-11")} />
          <label htmlFor="idea-description" className="mt-4 block text-body">What it is</label>
          <textarea
            id="idea-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={1000}
            className={cn(field, "py-2.5")}
          />
        </>
      )}

      <p className="mt-4 text-body">Kind</p>
      <p className="mb-2 text-footnote text-text-secondary">
        Spectacle makes a party look better; a system makes it run better.
      </p>
      <Segmented
        label="Kind"
        value={kind || "NONE"}
        onChange={(next) => setKind(next === "NONE" ? "" : next)}
        options={[
          { value: "SPECTACLE", label: "Spectacle" },
          { value: "SYSTEM", label: "System" },
          { value: "NONE", label: "Untagged" },
        ]}
      />

      <div className="mt-4">
        <AreaPicker value={areas} onChange={setAreas} options={areaNames} />
      </div>

      {idea ? (
        <>
          <div className="-mx-4 mt-3">
            <SelectRow
              label="Status"
              value={status}
              onChange={(next) => setStatus(next as Status)}
              options={(Object.keys(STATUS_LABEL) as Status[]).map((value) => ({ value, label: STATUS_LABEL[value] }))}
            />
          </div>
          {status === "DONE" && idea.status !== "DONE" ? (
            <p className="text-footnote text-text-secondary">Credited to the active term. Move it to your Footprint in the Manual at handover.</p>
          ) : null}
          <label htmlFor="idea-note" className="mt-4 block text-body">Note</label>
          <textarea id="idea-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={cn(field, "py-2.5")} />
        </>
      ) : null}

      {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
      <Button type="submit" size="lg" className="mt-4" loading={save.pending} disabled={!idea && title.trim().length < 3}>
        {idea ? "Save" : "Add to the board"}
      </Button>
    </form>
  );
}

function SettleForm({ idea, candidates, onDone }: { idea: BoardIdeaView; candidates: BoardIdeaView[]; onDone: () => void }) {
  // Nothing chosen for the chair, unless the Manual says so: a rename carries status, so it is never the default.
  const [as, setAs] = React.useState<"DONE" | "RENAMED" | "DROPPED" | null>(idea.suggested);
  const [target, setTarget] = React.useState(candidates[0]?.key ?? "");
  const [reason, setReason] = React.useState("");
  const save = useAction();
  const who = bare(idea.chair) || "its chair";
  return (
    <div className="px-4 pb-6">
      <Segmented
        label="What became of it"
        value={as ?? ("" as "DONE")}
        onChange={setAs}
        options={[
          { value: "DONE", label: "Done" },
          ...(candidates.length > 0 ? [{ value: "RENAMED" as const, label: "Renamed" }] : []),
          { value: "DROPPED", label: "Dropped" },
        ]}
      />
      {as === "DONE" ? (
        <p className="mt-3 text-subhead text-text-secondary">
          Credited to {who}{idea.creditTerm ? `, ${idea.creditTerm}` : ""}.
          {idea.suggested === "DONE" ? " It is in his Footprint cell now." : ""}
        </p>
      ) : null}
      {as === "RENAMED" ? (
        <>
          <p className="mt-3 text-subhead text-text-secondary">The same idea under a new name: its status, tags, plan and history carry across. If the new entry is a different idea split from this one, choose Done or Dropped instead, and the new entry keeps its own status.</p>
          <div className="-mx-4 mt-2">
            <SelectRow label="It is now" value={target} onChange={setTarget} options={candidates.map((candidate) => ({ value: candidate.key, label: candidate.title }))} />
          </div>
        </>
      ) : null}
      {as === "DROPPED" ? (
        <label className="mt-3 block text-subhead text-text-secondary">
          Why, in one line
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            placeholder="Superseded by the app, or no longer wanted"
            className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body text-text placeholder:text-text-secondary"
          />
        </label>
      ) : null}
      <Button
        size="lg"
        className="mt-4"
        loading={save.pending}
        disabled={as === null || (as === "RENAMED" && !target) || (as === "DROPPED" && reason.trim().length < 8)}
        onClick={() =>
          save.run(
            () => settleIdea(as === "DONE" ? { key: idea.key, as } : as === "RENAMED" ? { key: idea.key, as, to: target } : { key: idea.key, as: "DROPPED", reason }),
            { onSuccess: onDone },
          )
        }
      >
        {as === null ? "Choose what became of it" : as === "DONE" ? "Mark it done" : as === "RENAMED" ? "Carry it across" : "Drop it"}
      </Button>
      <p className="mt-2 text-footnote text-text-secondary">Kept on the idea with your name and the date.</p>
      {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
    </div>
  );
}

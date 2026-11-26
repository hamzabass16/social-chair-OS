"use client";

import { format, parseISO } from "date-fns";
import { ArrowRight, Check, ExternalLink, Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { deleteMeetingNote, saveMeetingNote, setSummerItem, setSummerOwner } from "@/app/(app)/summer/actions";
import { Button } from "@/components/ui/button";
import { ListButtonRow } from "@/components/ui/list";
import { SelectRow } from "@/components/ui/select-row";
import { Sheet } from "@/components/ui/sheet";
import { PLAN_SECTIONS } from "@/lib/seed-data/summer-items";
import { houseDay, houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Note = { id: string; metOn: string; notes: string; brotherId: string | null; brotherName: string | null };

export type ChecklistRow = {
  key: string;
  title: string;
  detail: string | null;
  meeting: { section: string; role: string } | null;
  link: { href: string; label: string; external: boolean } | null;
  done: boolean;
  doneAt: string | null;
  doneBy: string | null;
  ownerId: string | null;
  ownerName: string | null;
  notes: Note[];
};

const sectionTitle = (key: string) => PLAN_SECTIONS.find((section) => section.key === key)?.title ?? key;

export function SummerChecklist({
  termId,
  items,
  done,
  total,
  roster,
  canEdit,
}: {
  termId: string;
  items: ChecklistRow[];
  done: number;
  total: number;
  roster: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const tick = useAction();
  const [owning, setOwning] = React.useState<ChecklistRow | null>(null);
  const [noting, setNoting] = React.useState<{ item: ChecklistRow; note: Note | null } | null>(null);
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <>
      <section className="mb-6 rounded-card bg-surface p-4 lg:max-w-3xl">
        <div className="flex items-baseline justify-between">
          <span className="section-header">Progress</span>
          <span className="data text-subhead">
            {done}/{total}
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress">
          <div className="h-full rounded-full bg-ok transition-[width] duration-300" style={{ width: `${percent}%` }} />
        </div>
      </section>

      {tick.error ? <p className="mb-3 px-4 text-footnote text-danger">{tick.error}</p> : null}

      <ol className="list-card overflow-hidden rounded-card bg-surface lg:max-w-3xl">
        {items.map((item) => (
          <li key={item.key} className="flex items-start gap-2 px-2 py-3">
            <button
              type="button"
              aria-pressed={item.done}
              aria-label={item.done ? `Mark ${item.title} not done` : `Complete ${item.title}`}
              disabled={!canEdit || tick.pending}
              onClick={() => tick.run(() => setSummerItem(termId, item.key, !item.done))}
              className="flex size-11 shrink-0 items-center justify-center"
            >
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border transition-colors",
                  item.done ? "border-ok bg-ok text-bg" : "border-hairline",
                )}
              >
                {item.done ? <Check className="size-3.5" aria-hidden /> : null}
              </span>
            </button>

            <div className="min-w-0 flex-1 pt-2.5 pr-2">
              <p className={cn("text-body", item.done && "text-text-tertiary line-through")}>{item.title}</p>
              {item.detail ? <p className="mt-0.5 text-footnote text-text-secondary">{item.detail}</p> : null}
              {item.done && item.doneAt ? (
                <p className="data mt-0.5 text-caption text-text-tertiary">
                  Done {houseTime(item.doneAt, "d MMM")}
                  {item.doneBy ? ` · ${item.doneBy}` : ""}
                </p>
              ) : null}

              <div className="mt-1 flex flex-wrap items-center gap-x-4">
                {item.link ? (
                  item.link.external ? (
                    <a href={item.link.href} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1 text-subhead text-accent-text hover:underline">
                      {item.link.label}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  ) : (
                    // No prefetch: a link carrying ?term= changes the selection when it is followed.
                    <Link href={item.link.href as Route} prefetch={false} className="flex min-h-11 items-center gap-1 text-subhead text-accent-text hover:underline">
                      {item.link.label}
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  )
                ) : null}
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setOwning(item)}
                  className={cn(
                    "flex min-h-11 items-center text-subhead",
                    item.ownerName ? "text-text-secondary" : "text-text-tertiary",
                    canEdit && "hover:underline",
                  )}
                >
                  {item.ownerName ?? (canEdit ? "Assign" : "Unassigned")}
                </button>
              </div>

              {item.meeting ? (
                <div className="mt-2 rounded-md bg-surface-2/60 px-3 py-2">
                  <p className="section-header">Notes · shown under {sectionTitle(item.meeting.section)}</p>
                  {item.notes.length === 0 ? (
                    <p className="mt-1 text-footnote text-text-secondary">None yet. Add them straight after the meeting.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-hairline">
                      {item.notes.map((note) => (
                        <li key={note.id} className="py-2">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => setNoting({ item, note })}
                            className="block min-h-11 w-full text-left"
                          >
                            <span className="data block text-caption text-text-secondary">
                              {format(parseISO(note.metOn), "d MMM yyyy")}
                              {note.brotherName ? ` · Br. ${note.brotherName}` : ""}
                            </span>
                            <span className="mt-0.5 block text-subhead whitespace-pre-line text-text">{note.notes}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => setNoting({ item, note: null })}
                      className="mt-1 flex min-h-11 items-center gap-1 text-subhead text-accent-text hover:underline"
                    >
                      <Plus className="size-4" aria-hidden />
                      Add notes
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <Sheet open={owning !== null} onOpenChange={(open) => !open && setOwning(null)} title="Owner" description={owning?.title}>
        {owning ? <OwnerPicker termId={termId} item={owning} roster={roster} onDone={() => setOwning(null)} /> : null}
      </Sheet>

      <Sheet
        open={noting !== null}
        onOpenChange={(open) => !open && setNoting(null)}
        title={noting?.note ? "Edit notes" : `Notes · ${noting?.item.title ?? ""}`}
        description={noting?.item.meeting ? `They appear in the plan under ${sectionTitle(noting.item.meeting.section)}.` : undefined}
      >
        {noting ? (
          <NoteForm key={noting.note?.id ?? "new"} termId={termId} item={noting.item} note={noting.note} roster={roster} onDone={() => setNoting(null)} />
        ) : null}
      </Sheet>
    </>
  );
}

function OwnerPicker({
  termId,
  item,
  roster,
  onDone,
}: {
  termId: string;
  item: ChecklistRow;
  roster: { id: string; name: string }[];
  onDone: () => void;
}) {
  const save = useAction();
  const choose = (id: string | null) => save.run(() => setSummerOwner(termId, item.key, id), { onSuccess: onDone });
  return (
    <div className="px-4 pb-6">
      {save.error ? <p className="mb-2 text-footnote text-danger">{save.error}</p> : null}
      <div className="list-card overflow-hidden rounded-card bg-surface-2/40">
        {item.ownerId ? <ListButtonRow label="Unassign" onClick={() => choose(null)} /> : null}
        {roster.map((brother) => (
          <ListButtonRow key={brother.id} label={brother.name} selected={brother.id === item.ownerId} onClick={() => choose(brother.id)} />
        ))}
      </div>
    </div>
  );
}

function NoteForm({
  termId,
  item,
  note,
  roster,
  onDone,
}: {
  termId: string;
  item: ChecklistRow;
  note: Note | null;
  roster: { id: string; name: string }[];
  onDone: () => void;
}) {
  const [brotherId, setBrotherId] = React.useState(note?.brotherId ?? "");
  const [metOn, setMetOn] = React.useState(note?.metOn ?? houseDay());
  const [text, setText] = React.useState(note?.notes ?? "");
  const save = useAction();
  const remove = useAction();

  return (
    <form
      className="px-4 pb-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save.run(
          () =>
            saveMeetingNote({
              id: note?.id ?? null,
              termId,
              itemKey: item.key,
              brotherId: brotherId || null,
              metOn,
              notes: text,
            }),
          { onSuccess: onDone },
        );
      }}
    >
      <div className="-mx-4">
        <SelectRow
          label="Met with"
          value={brotherId}
          onChange={setBrotherId}
          options={[{ value: "", label: item.meeting?.role ?? "Choose" }, ...roster.map((b) => ({ value: b.id, label: b.name }))]}
        />
      </div>
      <label htmlFor="note-date" className="mt-2 block text-body">
        Date
      </label>
      <input id="note-date" type="date" value={metOn} onChange={(e) => setMetOn(e.target.value)} className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body" />
      <label htmlFor="note-text" className="mt-4 block text-body">
        What was said
      </label>
      <textarea
        id="note-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        maxLength={4000}
        className="mt-2 w-full rounded-md bg-surface-2 px-3 py-2.5 text-body"
      />
      {save.error || remove.error ? <p className="mt-2 text-footnote text-danger">{save.error ?? remove.error}</p> : null}
      <Button type="submit" size="lg" className="mt-4" loading={save.pending} disabled={!text.trim()}>
        Save notes
      </Button>
      {note ? (
        <Button
          type="button"
          variant="ghost"
          className="mt-2"
          loading={remove.pending}
          onClick={() => remove.run(() => deleteMeetingNote(note.id, termId), { onSuccess: onDone })}
        >
          Delete these notes
        </Button>
      ) : null}
    </form>
  );
}

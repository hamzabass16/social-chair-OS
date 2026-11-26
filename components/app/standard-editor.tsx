"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";

import { applyUpcomingAction, saveStandardAction } from "@/app/(app)/more/sync/actions";
import { PasteBox } from "@/components/app/sync-review";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Column = { field: string; label: string; kind: "text" | "number" | "textarea" | "select" | "boolean"; options?: string[] };
type Row = { key: string; name: string; fields: Record<string, string | number | boolean | null> };
type Outcome = { changeLog: string | null; paste: { where: string; text: string } | null; note?: string | null };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

function ItemForm({ dataset, columns, row, owned, onSaved }: { dataset: string; columns: Column[]; row: Row | null; owned: boolean; onSaved: (outcome: Outcome) => void }) {
  const action = useAction();
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(columns.map((c) => [c.field, row?.fields[c.field] === null || row?.fields[c.field] === undefined ? (c.kind === "boolean" ? "false" : (c.options?.[0] ?? "")) : String(row.fields[c.field])])),
  );
  const [reason, setReason] = React.useState("");
  // Only the fields this item carries: a darty post has no area in the Manual.
  const darty = values.appliesTo === "DARTY";
  // What this item carries: a price has no carrier; a darty post has no area in the Manual.
  const shown = columns.filter((c) => (c.field === "area" ? !darty : !row || c.field in row.fields));

  function fieldsOut() {
    return Object.fromEntries(
      shown.map((c) => [c.field, c.kind === "boolean" ? values[c.field] === "true" : c.kind === "number" ? (values[c.field].trim() === "" ? null : Number(values[c.field])) : values[c.field].trim()]),
    );
  }

  return (
    <form
      className="grid gap-4 px-4 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(async () => {
          const result = await saveStandardAction(dataset, row?.key ?? null, fieldsOut(), row || owned ? reason : null);
          if (result.ok) onSaved(result);
          return result;
        });
      }}
    >
      {action.error ? (
        <p role="alert" className="text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      {shown.map((c) =>
        c.kind === "boolean" ? (
          <label key={c.field} className="flex min-h-11 items-center gap-3 text-body">
            <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={values[c.field] === "true"} onChange={(e) => setValues({ ...values, [c.field]: String(e.target.checked) })} />
            {c.label}
          </label>
        ) : (
        <label key={c.field} className="grid gap-1 text-footnote text-text-secondary">
          {c.label}
          {c.kind === "textarea" ? (
            <textarea className={cn(field, "min-h-24 py-2")} value={values[c.field]} maxLength={2000} onChange={(e) => setValues({ ...values, [c.field]: e.target.value })} />
          ) : c.kind === "select" ? (
            <select className={field} value={values[c.field]} onChange={(e) => setValues({ ...values, [c.field]: e.target.value })}>
              {c.options!.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          ) : (
            <input
              className={cn(field, c.kind === "number" && "data")}
              type={c.kind === "number" ? "number" : "text"}
              step="any"
              inputMode={c.kind === "number" ? "decimal" : undefined}
              value={values[c.field]}
              maxLength={200}
              onChange={(e) => setValues({ ...values, [c.field]: e.target.value })}
            />
          )}
        </label>
        ),
      )}
      {row || owned ? (
        <label className="grid gap-1 text-footnote text-text-secondary">
          Why, in one line
          <input className={field} value={reason} maxLength={300} required placeholder="Recorded with your name and the date" onChange={(e) => setReason(e.target.value)} />
        </label>
      ) : null}
      <Button type="submit" className="min-h-11" disabled={action.pending}>
        {row ? "Save the change" : "Add to the standard"}
      </Button>
    </form>
  );
}

function Outcome({ outcome, owned, onDone }: { outcome: Outcome; owned: boolean; onDone: () => void }) {
  if (owned) {
    return (
      <div role="status" className="grid gap-3 px-4 pb-4">
        <p className="text-subhead">The app holds the working copy; the Manual is the written record. Add both lines to the Manual.</p>
        {outcome.paste ? (
          <>
            <p className="text-subhead font-medium">1. In the section</p>
            <PasteBox {...outcome.paste} />
          </>
        ) : null}
        {outcome.changeLog ? (
          <>
            <p className="text-subhead font-medium">2. In the Change Log</p>
            <PasteBox where="The Manual → Change Log" text={outcome.changeLog} />
          </>
        ) : null}
        {outcome.note ? <p className="text-footnote text-text-secondary">{outcome.note}</p> : null}
        <p className="text-footnote text-text-secondary">Closing this defers it, never skips it: the change stays in Sync review until a sync finds its code in the Change Log.</p>
        <Button variant="secondary" className="min-h-11" onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="grid gap-3 px-4 pb-4">
      {outcome.paste ? (
        <>
          <p className="text-subhead font-medium">Now add this to the document</p>
          <PasteBox {...outcome.paste} />
          <p className="text-footnote text-text-secondary">It shows in Sync review until the next sync finds the document matching, then clears itself.</p>
        </>
      ) : null}
      {outcome.changeLog ? (
        <>
          <p className="text-subhead font-medium">And this line to the Manual&apos;s Change Log</p>
          <PasteBox where="The Manual → Change Log" text={outcome.changeLog} />
        </>
      ) : null}
      <Button variant="secondary" className="min-h-11" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

/**
 * One standard — what new events copy, or what the app applies — edited in
 * the app. The document is kept in step by pasting what the app hands over;
 * events already created are brought in line separately, below.
 */
export function StandardEditor({
  dataset,
  label,
  columns,
  rows,
  fixedSet,
  unreadable,
  owned = false,
}: {
  dataset: string;
  label: string;
  columns: Column[];
  rows: Row[];
  /** A fixed set of inputs: edit, never add or remove. */
  fixedSet: boolean;
  unreadable: string | null;
  /** App-owned: every change, additions too, is recorded in the Manual. */
  owned?: boolean;
}) {
  const [editing, setEditing] = React.useState<{ row: Row | null } | null>(null);
  const [removing, setRemoving] = React.useState<Row | null>(null);
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  const remove = useAction();
  const [reason, setReason] = React.useState("");

  return (
    <>
      {unreadable ? (
        <p role="alert" className="mb-4 rounded-card border border-warn/40 bg-warn/10 px-4 py-3 text-subhead">
          The document couldn&apos;t be read: {unreadable} Edits wait until it reads again, so none is lost.
        </p>
      ) : null}
      <ListSection
        header={label}
        footer={
          owned
            ? "The app holds the working copy; the Manual is the written record. Every change, additions too, asks for a reason and gives you the lines to add to the Manual. New events copy the standard; events already created keep theirs."
            : fixedSet
              ? "A fixed set of inputs: edit one, and the calculator follows at once."
              : "Edits change new events at once. Events already created keep theirs until you apply below."
        }
      >
        {rows.map((row) => (
          <div key={row.key} className="flex min-h-11 items-center gap-2 px-4 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-body">{row.name}</span>
              <span className="data block truncate text-footnote text-text-secondary">
                {columns
                  .filter((c) => c.kind !== "textarea" && c.field !== "name" && c.field !== "title" && c.field !== "event" && c.field in row.fields)
                  .map((c) => row.fields[c.field])
                  .filter((v) => v !== null && v !== "" && String(v) !== row.name)
                  .join(" · ")}
              </span>
            </span>
            <button type="button" aria-label={`Edit ${row.name}`} disabled={Boolean(unreadable)} onClick={() => setEditing({ row })} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text disabled:opacity-30">
              <Pencil className="size-4" aria-hidden />
            </button>
            {fixedSet ? null : (
              <button type="button" aria-label={`Remove ${row.name}`} disabled={Boolean(unreadable)} onClick={() => setRemoving(row)} className="-mr-3 flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-danger disabled:opacity-30">
                <Trash2 className="size-4" aria-hidden />
              </button>
            )}
          </div>
        ))}
        {fixedSet ? null : (
          <div className="px-4 py-2">
            <Button variant="secondary" size="sm" className="min-h-11" disabled={Boolean(unreadable)} onClick={() => setEditing({ row: null })}>
              <Plus className="size-4" aria-hidden /> Add
            </Button>
          </div>
        )}
      </ListSection>

      <Sheet
        open={editing !== null || outcome !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            setOutcome(null);
          }
        }}
        title={outcome ? (owned ? "Record this in the Manual" : "Saved") : editing?.row ? `Change ${editing.row.name}` : "Add to the standard"}
        description={outcome ? undefined : editing?.row || owned ? "A one-line reason, kept with your name and the date." : undefined}
      >
        {outcome ? (
          <Outcome
            outcome={outcome}
            owned={owned}
            onDone={() => {
              setOutcome(null);
              setEditing(null);
            }}
          />
        ) : editing ? (
          <ItemForm key={editing.row?.key ?? "new"} dataset={dataset} columns={columns} row={editing.row} owned={owned} onSaved={setOutcome} />
        ) : null}
      </Sheet>

      <Sheet open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)} title={`Remove ${removing?.name ?? ""}`} description="A removal needs a one-line reason. Events already created keep it until you apply below.">
        <form
          className="grid gap-4 px-4 pb-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!removing) return;
            void remove.run(async () => {
              const result = await saveStandardAction(dataset, removing.key, null, reason);
              if (result.ok) {
                setRemoving(null);
                setReason("");
                setOutcome(result);
              }
              return result;
            });
          }}
        >
          {remove.error ? <p role="alert" className="text-subhead text-danger">{remove.error}</p> : null}
          <label className="grid gap-1 text-footnote text-text-secondary">
            Why, in one line
            <input className={field} value={reason} maxLength={300} required onChange={(e) => setReason(e.target.value)} />
          </label>
          <Button type="submit" variant="secondary" className="min-h-11 text-danger" disabled={remove.pending}>
            Remove from the standard
          </Button>
        </form>
      </Sheet>
    </>
  );
}

type NamedPost = { id: string; name: string; assigned: string[]; op: string };
type PlanEvent = { event: { id: string; name: string; date: string }; lines: string[]; named: NamedPost[]; guests?: number };

/**
 * Brings events already created into line with the standard. Lists exactly
 * what would change, and touches a post with brothers on it — or an event
 * whose guests were priced at the old tariff — only once it is ticked.
 */
export function ApplyUpcoming({ dataset, plan, fingerprint }: { dataset: "job-posts" | "tariff"; plan: PlanEvent[]; fingerprint: string }) {
  const action = useAction();
  const [ack, setAck] = React.useState<Set<string>>(new Set());
  const [done, setDone] = React.useState<{ changed: number; skipped: number } | null>(null);
  const toggle = (id: string) => setAck((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  return (
    <ListSection header="Apply to upcoming events" footer="Past events, and events already under way, are never changed. Nothing is touched until you press Apply.">
      {plan.length === 0 ? (
        <p className="px-4 py-3 text-subhead text-text-secondary">Every upcoming event already matches the standard.</p>
      ) : (
        <>
          <ul className="divide-y divide-hairline">
            {plan.map(({ event, lines, named, guests }) => (
              <li key={event.id} className="px-4 py-3">
                <p className="text-subhead font-medium">
                  {event.name} <span className="data text-footnote font-normal text-text-secondary">{event.date}</span>
                </p>
                <ul className="mt-1 list-disc pl-5 text-footnote text-text-secondary">
                  {lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {named.map((post) => (
                  <label key={post.id} className="mt-2 flex min-h-11 items-start gap-3 text-footnote">
                    <input type="checkbox" className="mt-1 size-5 accent-[var(--accent)]" checked={ack.has(post.id)} onChange={() => toggle(post.id)} />
                    <span>
                      <span className="text-text">{post.op === "remove" ? "Remove" : "Change"} {post.name}</span>, with {post.assigned.join(", ")} on it{post.op === "remove" ? " — their assignments go with it" : ""}.
                    </span>
                  </label>
                ))}
                {guests ? (
                  <label className="mt-2 flex min-h-11 items-start gap-3 text-footnote">
                    <input type="checkbox" className="mt-1 size-5 accent-[var(--accent)]" checked={ack.has(event.id)} onChange={() => toggle(event.id)} />
                    <span className="text-text">{guests} guests already submitted at the old prices; their price checks change too.</span>
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
          {action.error ? <p role="alert" className="px-4 text-subhead text-danger">{action.error}</p> : null}
          {done ? (
            <p role="status" className="px-4 py-2 text-subhead">
              Applied {done.changed} {done.changed === 1 ? "change" : "changes"}{done.skipped ? `; ${done.skipped} left alone, not ticked` : ""}.
            </p>
          ) : null}
          <div className="px-4 py-3">
            <Button
              className="min-h-11"
              disabled={action.pending}
              onClick={() =>
                void action.run(async () => {
                  const result = await applyUpcomingAction(dataset, [...ack], fingerprint);
                  if (result.ok) setDone(result);
                  return result;
                })
              }
            >
              Apply to upcoming events
            </Button>
          </div>
        </>
      )}
    </ListSection>
  );
}

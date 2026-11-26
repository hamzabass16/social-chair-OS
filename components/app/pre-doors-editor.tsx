"use client";

import { Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";

import { addPreDoorsItem, editPreDoorsItem, removePreDoorsItem, setRosterCheckHidden, type PreDoorsItemInput } from "@/app/(app)/doors/actions";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import type { PreDoorsState } from "@/lib/pre-doors";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Item = PreDoorsState["items"][number];
const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

function ItemForm({ eventId, item, onDone }: { eventId: string; item: Item | null; onDone: () => void }) {
  const action = useAction();
  const [value, setValue] = React.useState<PreDoorsItemInput>({ title: item?.title ?? "", detail: item?.detail ?? "", time: item?.time ?? "", owner: item?.owner ?? "" });
  const set = (patch: Partial<PreDoorsItemInput>) => setValue((current) => ({ ...current, ...patch }));
  return (
    <form
      className="grid gap-4 px-4 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => (item ? editPreDoorsItem(eventId, item.key, value) : addPreDoorsItem(eventId, value)), { onSuccess: onDone });
      }}
    >
      {action.error ? (
        <p role="alert" className="text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      <label className="grid gap-1 text-footnote text-text-secondary">
        Check
        <input className={field} value={value.title} maxLength={120} required onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        What done looks like
        <textarea className={cn(field, "min-h-20 py-2")} value={value.detail} maxLength={400} onChange={(e) => set({ detail: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-footnote text-text-secondary">
          Time
          <input className={field} value={value.time ?? ""} maxLength={20} placeholder="8:00 PM" onChange={(e) => set({ time: e.target.value })} />
        </label>
        <label className="grid gap-1 text-footnote text-text-secondary">
          Owner
          <input className={field} value={value.owner ?? ""} maxLength={60} placeholder="Br. Risk" onChange={(e) => set({ owner: e.target.value })} />
        </label>
      </div>
      <Button type="submit" className="min-h-11" disabled={action.pending}>
        {item ? "Save" : "Add check"}
      </Button>
    </form>
  );
}

/**
 * This event's checklist, editable: add a check, edit or remove one. The
 * roster check is computed, so it can only be hidden. The standard and other
 * events are untouched.
 */
export function PreDoorsEditor({ eventId, state }: { eventId: string; state: PreDoorsState }) {
  const action = useAction();
  const [editing, setEditing] = React.useState<{ item: Item | null } | null>(null);
  return (
    <details className="mt-8 rounded-card bg-surface">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-body font-medium">Edit this event&apos;s checklist</summary>
      <div className="border-t border-hairline">
        <p className="px-4 pt-3 text-footnote text-text-secondary">
          {state.own ? "This event's own checklist, copied from the standard." : "This event uses the standard checklist. The first edit gives it its own copy."} Edits change this event only.
        </p>
        {action.error ? (
          <p role="alert" className="px-4 pt-2 text-subhead text-danger">
            {action.error}
          </p>
        ) : null}
        <ul className="py-1">
          {state.items.map((item) => (
            <li key={item.key} className="flex min-h-11 items-center gap-2 px-4">
              <span className="min-w-0 flex-1 truncate text-body">{item.title}</span>
              <button type="button" aria-label={`Edit ${item.title}`} onClick={() => setEditing({ item })} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text">
                <Pencil className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label={`Remove ${item.title}`}
                disabled={action.pending}
                onClick={() => {
                  if (window.confirm(`Remove “${item.title}” from this event's checklist${item.done ? `, and ${item.brotherName}'s tick` : ""}?`)) void action.run(() => removePreDoorsItem(eventId, item.key));
                }}
                className="-mr-3 flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
          <li className="flex min-h-11 items-center gap-2 px-4">
            <span className={cn("min-w-0 flex-1 truncate text-body", state.roster.hidden && "text-text-tertiary")}>
              Roster 100% filled <span className="text-footnote text-text-secondary">· computed{state.roster.hidden ? ", hidden" : ""}</span>
            </span>
            <Button variant="ghost" size="sm" className="-mr-3 min-h-11" disabled={action.pending} onClick={() => void action.run(() => setRosterCheckHidden(eventId, !state.roster.hidden))}>
              {state.roster.hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
              {state.roster.hidden ? "Show" : "Hide"}
            </Button>
          </li>
        </ul>
        <div className="px-4 pb-3">
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setEditing({ item: null })}>
            <Plus className="size-4" aria-hidden /> Add a check
          </Button>
        </div>
      </div>
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={editing?.item ? "Edit check" : "Add a check"} description="For this event only.">
        {editing ? <ItemForm key={editing.item?.key ?? "new"} eventId={eventId} item={editing.item} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </details>
  );
}

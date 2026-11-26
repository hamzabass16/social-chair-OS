"use client";

import * as React from "react";

import { createTerm, setActiveTerm, setTermChair } from "@/app/(app)/more/terms/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { StatusPill } from "@/components/ui/status";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type TermRow = { id: string; label: string; startsOn: string; endsOn: string; isActive: boolean; chairId: string | null; chairName: string | null };
type Brother = { id: string; name: string };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

/**
 * Terms, newest first. The next one is prefilled from the last — label and
 * dates a year on, the same chair until changed — so rolling over is one
 * confirmation. A different chair is what opens a handover.
 */
export function TermsScreen({ rows, brothers, defaults }: { rows: TermRow[]; brothers: Brother[]; defaults: { label: string; startsOn: string; endsOn: string; chairId: string | null } }) {
  const action = useAction();
  const [draft, setDraft] = React.useState({ ...defaults, activate: true });
  const [open, setOpen] = React.useState(false);
  const previousChair = rows[0]?.chairId ?? null;

  return (
    <>
      {action.error ? (
        <p role="alert" className="mb-4 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger">
          {action.error}
        </p>
      ) : null}

      <ListSection
        header="Next term"
        footer={
          draft.chairId && previousChair && draft.chairId !== previousChair
            ? "As drafted, a different chair: activating it opens a handover from the current one."
            : "As drafted, the same chair: no handover, and the yearly upkeep is on the summer checklist. Change the chair above if the role is passing on."
        }
      >
        {open ? (
          <form
            className="grid gap-3 px-4 py-3 lg:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void action.run(() => createTerm(draft), { onSuccess: () => setOpen(false) });
            }}
          >
            <label className="grid gap-1 text-footnote text-text-secondary">
              Label
              <input className={field} value={draft.label} maxLength={40} required onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            </label>
            <label className="grid gap-1 text-footnote text-text-secondary">
              Social Chair
              <select className={field} value={draft.chairId ?? ""} onChange={(e) => setDraft({ ...draft, chairId: e.target.value || null })}>
                <option value="">Not named yet</option>
                {brothers.map((brother) => (
                  <option key={brother.id} value={brother.id}>
                    Br. {brother.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-footnote text-text-secondary">
              Starts
              <input type="date" className={cn(field, "data")} value={draft.startsOn} required onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })} />
            </label>
            <label className="grid gap-1 text-footnote text-text-secondary">
              Ends
              <input type="date" className={cn(field, "data")} value={draft.endsOn} required onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })} />
            </label>
            <label className="flex min-h-11 items-center gap-3 text-body lg:col-span-2">
              <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={draft.activate} onChange={(e) => setDraft({ ...draft, activate: e.target.checked })} />
              Make it the active term
            </label>
            <div className="flex gap-2 lg:col-span-2">
              <Button type="submit" className="min-h-11" disabled={action.pending}>
                Create {draft.label || "term"}
              </Button>
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <p className="min-w-0 flex-1 text-body">
              <span className="font-medium">{defaults.label}</span>{" "}
              <span className="data text-footnote text-text-secondary">
                {defaults.startsOn} → {defaults.endsOn}
              </span>
            </p>
            <Button className="min-h-11" onClick={() => setOpen(true)}>
              Review and create
            </Button>
          </div>
        )}
      </ListSection>

      <ListSection header="Terms" footer="Past terms stay readable from the header. Only the active term is editable.">
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-subhead text-text-secondary">No terms yet. Create the first above.</p>
        ) : (
          rows.map((term) => (
            <div key={term.id} className="grid gap-2 px-4 py-3 lg:grid-cols-[1fr_16rem_auto] lg:items-center lg:gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-body font-medium">
                  {term.label}
                  {term.isActive ? <StatusPill tone="ok">Active</StatusPill> : null}
                </p>
                <p className="data text-footnote text-text-secondary">
                  {term.startsOn} → {term.endsOn}
                </p>
              </div>
              <label className="grid gap-1 text-footnote text-text-secondary">
                <span className="sr-only">Social Chair of {term.label}</span>
                <select
                  className={field}
                  value={term.chairId ?? ""}
                  disabled={action.pending}
                  onChange={(e) => void action.run(() => setTermChair(term.id, e.target.value || null))}
                >
                  <option value="">Chair not named</option>
                  {[...brothers, ...(term.chairId && !brothers.some((b) => b.id === term.chairId) ? [{ id: term.chairId, name: term.chairName ?? "Former brother" }] : [])].map((brother) => (
                    <option key={brother.id} value={brother.id}>
                      Br. {brother.name}
                    </option>
                  ))}
                </select>
              </label>
              {term.isActive ? (
                <span className="hidden lg:block" />
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 justify-self-start"
                  disabled={action.pending}
                  onClick={() => {
                    if (window.confirm(`Make ${term.label} the active term? Everything new is recorded under it.`)) void action.run(() => setActiveTerm(term.id));
                  }}
                >
                  Make active
                </Button>
              )}
            </div>
          ))
        )}
      </ListSection>
    </>
  );
}

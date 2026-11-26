"use client";

import { Check, Undo2, X } from "lucide-react";
import * as React from "react";

import { addGreenAction, decideGreensAction } from "@/app/(app)/more/greens/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { useAction } from "@/lib/use-action";

export type GreensRow = { id: string; name: string; status: "PENDING" | "APPROVED" | "DENIED"; firstSeen: string };

/**
 * New names from The Greens wait here. One at a time on purpose: the doc
 * mixes usable nicknames with ones that must never be read aloud at a door,
 * so "approve all" would be the one button that defeats the point.
 */
export function GreensScreen({ rows }: { rows: GreensRow[] }) {
  const action = useAction();
  const [busy, setBusy] = React.useState<string | null>(null);
  const decide = async (id: string, status: GreensRow["status"]) => {
    setBusy(id);
    await action.run(() => decideGreensAction([id], status));
    setBusy(null);
  };

  const [name, setName] = React.useState("");
  const pending = rows.filter((row) => row.status === "PENDING");
  const approved = rows.filter((row) => row.status === "APPROVED");
  const denied = rows.filter((row) => row.status === "DENIED");

  const row = (entry: GreensRow, buttons: React.ReactNode) => (
    <div key={entry.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1 text-body">{entry.name}</span>
      <span className="flex shrink-0 gap-2">{buttons}</span>
    </div>
  );

  return (
    <>
      {action.error ? (
        <p role="alert" className="mb-4 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead">
          {action.error}
        </p>
      ) : null}

      <ListSection
        header={pending.length > 0 ? `To review · ${pending.length}` : "To review"}
        footer="Approve a name to put it in the AP password draw. Deny it and it is never drawn, and never asked about again."
      >
        {pending.length === 0 ? (
          <p className="px-4 py-6 text-center text-subhead text-text-secondary">
            Nothing new. A name added to The Greens in Drive appears here after the next sync.
          </p>
        ) : (
          pending.map((entry) =>
            row(
              entry,
              <>
                <Button size="sm" variant="secondary" className="min-h-11" disabled={busy === entry.id} onClick={() => decide(entry.id, "APPROVED")}>
                  <Check className="size-4" aria-hidden /> Approve
                </Button>
                <Button size="sm" variant="ghost" className="min-h-11" disabled={busy === entry.id} onClick={() => decide(entry.id, "DENIED")}>
                  <X className="size-4" aria-hidden /> Deny
                </Button>
              </>,
            ),
          )
        )}
      </ListSection>

      <ListSection header="Add a name" footer="Drawn at once. Sync review gives the line to add to The Greens in Drive, and clears when it is there.">
        <form
          className="flex gap-2 px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(() => addGreenAction(name), { onSuccess: () => setName("") });
          }}
        >
          <label className="sr-only" htmlFor="new-green">Name</label>
          <input id="new-green" className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="A new nickname" />
          <Button type="submit" className="min-h-11" disabled={action.pending || !name.trim()}>
            Add
          </Button>
        </form>
      </ListSection>

      <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
        <ListSection header={`In the draw · ${approved.length}`}>
          {approved.length === 0 ? (
            <p className="px-4 py-6 text-center text-subhead text-text-secondary">Approve names above. The T−0 lock draws from this list.</p>
          ) : (
            approved.map((entry) =>
              row(
                entry,
                <Button size="sm" variant="ghost" className="min-h-11" aria-label={`Deny ${entry.name}`} disabled={busy === entry.id} onClick={() => decide(entry.id, "DENIED")}>
                  <X className="size-4" aria-hidden /> Deny
                </Button>,
              ),
            )
          )}
        </ListSection>
        <ListSection header={`Denied · ${denied.length}`} footer="Kept so a resync never asks again.">
          {denied.length === 0 ? (
            <p className="px-4 py-6 text-center text-subhead text-text-secondary">None denied.</p>
          ) : (
            denied.map((entry) =>
              row(
                entry,
                <Button size="sm" variant="ghost" className="min-h-11" aria-label={`Review ${entry.name} again`} disabled={busy === entry.id} onClick={() => decide(entry.id, "PENDING")}>
                  <Undo2 className="size-4" aria-hidden /> Review again
                </Button>,
              ),
            )
          )}
        </ListSection>
      </div>
    </>
  );
}

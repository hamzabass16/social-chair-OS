"use client";

import { ExternalLink, Pencil, Plus } from "lucide-react";
import * as React from "react";

import { retireAccount, saveAccount, type AccountInput } from "@/app/(app)/more/accounts/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

export type AccountRow = {
  id: string;
  name: string;
  purpose: string;
  kind: "APP" | "ROLE";
  url: string | null;
  notes: string | null;
  ownerBrotherId: string | null;
  ownerName: string | null;
  retired: boolean;
};
type Brother = { id: string; name: string };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";
const KINDS = { APP: "What the app runs on", ROLE: "What the role runs on" } as const;

function AccountForm({ initial, brothers, onDone, id }: { initial: AccountInput; brothers: Brother[]; onDone: () => void; id: string | null }) {
  const action = useAction();
  const [value, setValue] = React.useState(initial);
  const set = (patch: Partial<AccountInput>) => setValue((current) => ({ ...current, ...patch }));
  return (
    <form
      className="grid gap-3 px-4 py-3 lg:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => saveAccount(id, value), { onSuccess: onDone });
      }}
    >
      {action.error ? (
        <p role="alert" className="text-subhead text-danger lg:col-span-2">
          {action.error}
        </p>
      ) : null}
      <label className="grid gap-1 text-footnote text-text-secondary">
        Name
        <input className={field} value={value.name} maxLength={80} required onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Owner now
        <select className={field} value={value.ownerBrotherId ?? ""} onChange={(e) => set({ ownerBrotherId: e.target.value || null })}>
          <option value="">Not recorded</option>
          {brothers.map((brother) => (
            <option key={brother.id} value={brother.id}>
              Br. {brother.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary lg:col-span-2">
        What it does
        <input className={field} value={value.purpose} maxLength={400} required onChange={(e) => set({ purpose: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Link
        <input className={cn(field, "data")} type="url" inputMode="url" placeholder="https://" value={value.url ?? ""} maxLength={500} onChange={(e) => set({ url: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Kind
        <select className={field} value={value.kind} onChange={(e) => set({ kind: e.target.value as AccountInput["kind"] })}>
          {Object.entries(KINDS).map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary lg:col-span-2">
        Notes
        <textarea className={cn(field, "min-h-20 py-2")} value={value.notes ?? ""} maxLength={1000} placeholder="Where the login lives, who else has access. Never the password." onChange={(e) => set({ notes: e.target.value })} />
      </label>
      <div className="flex gap-2 lg:col-span-2">
        <Button type="submit" className="min-h-11" disabled={action.pending}>
          Save
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * Every account the app or the role depends on, and who holds it now. Each
 * handover's checklist is built from this list, and marking an account's step
 * done makes the incoming chair its owner here.
 */
export function AccountsScreen({ rows, brothers }: { rows: AccountRow[]; brothers: Brother[] }) {
  const action = useAction();
  const [editing, setEditing] = React.useState<string | null>(null);
  const live = rows.filter((row) => !row.retired);
  const retired = rows.filter((row) => row.retired);

  const card = (row: AccountRow) =>
    editing === row.id ? (
      <AccountForm
        key={row.id}
        id={row.id}
        brothers={brothers}
        onDone={() => setEditing(null)}
        initial={{ name: row.name, purpose: row.purpose, kind: row.kind, url: row.url ?? "", notes: row.notes ?? "", ownerBrotherId: row.ownerBrotherId }}
      />
    ) : (
      <div key={row.id} className="flex items-start gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className={cn("text-body font-medium", row.retired && "text-text-tertiary")}>{row.name}</p>
          <p className="mt-0.5 text-footnote text-text-secondary">{row.purpose}</p>
          <p className="mt-1 text-footnote">
            <span className="text-text-secondary">Owner now </span>
            {row.ownerName ? <span>Br. {row.ownerName}</span> : <span className="text-warn">not recorded</span>}
          </p>
          {row.notes ? <p className="mt-1 text-footnote text-text-secondary">{row.notes}</p> : null}
          {row.url ? (
            <a href={row.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-footnote text-accent-text hover:underline">
              Open
              <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : null}
        </div>
        <div className="-my-2.5 -mr-3 flex shrink-0 items-center">
          {row.retired ? null : (
            <button type="button" onClick={() => setEditing(row.id)} aria-label={`Edit ${row.name}`} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text">
              <Pencil className="size-4" aria-hidden />
            </button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11"
            disabled={action.pending}
            onClick={() => {
              if (row.retired || window.confirm(`Retire ${row.name}? It leaves future handovers; past ones keep it.`)) void action.run(() => retireAccount(row.id, !row.retired));
            }}
          >
            {row.retired ? "Restore" : "Retire"}
          </Button>
        </div>
      </div>
    );

  return (
    <>
      {action.error ? (
        <p role="alert" className="mb-4 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
        {(["APP", "ROLE"] as const).map((kind) => (
          <ListSection
            key={kind}
            header={KINDS[kind]}
            footer={kind === "APP" ? "Handed over by hand, on purpose: the app never holds a credential that could." : "Passwords never go here. Change them at the handover."}
          >
            {live.filter((row) => row.kind === kind).map(card)}
            {live.every((row) => row.kind !== kind) ? <p className="px-4 py-6 text-center text-subhead text-text-secondary">None. Add one below.</p> : null}
          </ListSection>
        ))}
      </div>

      {editing === "new" ? (
        <ListSection header="New account">
          <AccountForm id={null} brothers={brothers} onDone={() => setEditing(null)} initial={{ name: "", purpose: "", kind: "ROLE", url: "", notes: "", ownerBrotherId: null }} />
        </ListSection>
      ) : (
        <Button variant="secondary" className="mb-8 min-h-11" onClick={() => setEditing("new")}>
          <Plus className="size-4" aria-hidden /> Add an account
        </Button>
      )}

      {retired.length > 0 ? (
        <ListSection header={`Retired · ${retired.length}`} footer="Kept because past handovers name them.">
          {retired.map(card)}
        </ListSection>
      ) : null}
    </>
  );
}

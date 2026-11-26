"use client";

import { Check, CircleCheck, ExternalLink, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { addHandoverItem, editHandoverItem, removeHandoverItem, setHandoverItem } from "@/app/(app)/more/handover/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import type { HandoverDetail } from "@/lib/handover";
import { HANDOVER_GROUPS } from "@/lib/seed-data/handover-items";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Item = HandoverDetail["items"][number];

const FOOTERS: Partial<Record<string, string>> = {
  "External accounts":
    "Deliberately manual. Automating them would mean this app holding a credential able to change IAM, billing and repository ownership. Marking one done makes the incoming chair its owner in Settings → Accounts.",
  "Role accounts": "What the role runs on. Marking one done makes the incoming chair its owner in Settings → Accounts.",
  "Incoming chair": "For the chair taking over. Some need someone in the house.",
};

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

function ItemEditor({ initial, onSave, onCancel, busy }: { initial: { title: string; why: string; group: string }; onSave: (value: { title: string; why: string; group: string }) => void; onCancel: () => void; busy: boolean }) {
  const [value, setValue] = React.useState(initial);
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
    >
      <label className="grid gap-1 text-footnote text-text-secondary">
        Step
        <input className={field} value={value.title} maxLength={160} required onChange={(e) => setValue({ ...value, title: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Why, and how
        <textarea className={cn(field, "min-h-20 py-2")} value={value.why} maxLength={1000} onChange={(e) => setValue({ ...value, why: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Group
        <select className={field} value={value.group} onChange={(e) => setValue({ ...value, group: e.target.value })}>
          {HANDOVER_GROUPS.map((group) => (
            <option key={group}>{group}</option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="min-h-11" disabled={busy}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Steps({ item, list = true }: { item: Item; list?: boolean }) {
  return (
    <>
      {item.href ? (
        // A link into docs/ is the runbook shown below the step, which says where the file is.
        item.href.startsWith("docs/") ? null : /^https?:/.test(item.href) ? (
          <a href={item.href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-footnote text-accent-text hover:underline">
            Open
            <ExternalLink className="size-3" aria-hidden />
          </a>
        ) : (
          <Link href={item.href as Route} className="inline-flex min-h-11 items-center text-footnote text-accent-text hover:underline">
            Go there
          </Link>
        )
      ) : null}
      {item.warning ? <p className="mt-2 text-footnote font-semibold text-text">{item.warning}</p> : null}
      {list && item.steps.length ? (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-footnote text-text-secondary">
          {item.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

export function HandoverScreen({
  detail,
  extras,
  runbooks,
}: {
  detail: HandoverDetail;
  /** Rendered under an item, by template key: the Footprints draft. */
  extras?: Partial<Record<string, React.ReactNode>>;
  /** A runbook's parts, by template key: shown in place of the item's short steps. */
  runbooks?: Partial<Record<string, React.ReactNode>>;
}) {
  const [pending, startTransition] = React.useTransition();
  const action = useAction();
  const [editing, setEditing] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const percent = detail.total === 0 ? 0 : Math.round((detail.done / detail.total) * 100);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await action.run(fn);
      if (result?.ok) after?.();
    });

  return (
    <>
      {action.error ? (
        <p role="alert" className="mb-6 flex gap-2 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {action.error}
        </p>
      ) : null}

      <section className="mb-8 rounded-card bg-surface p-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="section-header">
            Br. {detail.from.chair} → Br. {detail.to.chair}
          </span>
          <span className="data text-subhead">
            {detail.done}/{detail.total} · {percent}%
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className={cn("h-full rounded-full transition-[width] duration-300", detail.complete ? "bg-ok" : "bg-warn")} style={{ width: `${percent}%` }} />
        </div>
        {detail.started && !detail.complete ? (
          <p className="mt-3 flex items-start gap-2 text-footnote text-warn">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Started, not finished. A half-finished handover looks done, which is worse than not starting.
          </p>
        ) : null}
        {detail.complete ? (
          <p className="mt-3 flex items-center gap-1.5 text-footnote text-text-secondary">
            <CircleCheck className="size-3.5 shrink-0 text-ok" aria-hidden />
            Complete{detail.completedAt ? ` on ${houseTime(detail.completedAt, "d MMM yyyy")}` : ""}.
          </p>
        ) : null}
      </section>

      {HANDOVER_GROUPS.map((group) => {
        const items = detail.items.filter((item) => item.group === group);
        if (items.length === 0) return null;
        return (
          <ListSection key={group} header={group} footer={FOOTERS[group]}>
            {items.map((item) => (
              <div key={item.id} className="flex items-start gap-3 px-4 py-3">
                <button
                  type="button"
                  onClick={() => run(() => setHandoverItem(item.id, !item.done))}
                  disabled={pending}
                  aria-pressed={item.done}
                  aria-label={item.done ? `Mark ${item.title} not done` : `Complete ${item.title}`}
                  className="group -my-2.5 -ml-3 flex size-11 shrink-0 items-center justify-center rounded-full"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full border transition-colors",
                      item.done ? "border-ok bg-ok text-bg" : "border-hairline group-hover:border-text-tertiary",
                    )}
                  >
                    {item.done ? <Check className="size-3" /> : null}
                  </span>
                </button>

                <div className="min-w-0 flex-1">
                  {editing === item.id ? (
                    <ItemEditor
                      initial={{ title: item.title, why: item.why, group: item.group }}
                      busy={pending}
                      onCancel={() => setEditing(null)}
                      onSave={(value) => run(() => editHandoverItem(item.id, value), () => setEditing(null))}
                    />
                  ) : (
                    <>
                      <p className={cn("text-body", item.done && "text-text-tertiary line-through")}>{item.title}</p>
                      {item.why ? <p className="mt-1 text-footnote text-text-secondary">{item.why}</p> : null}
                      <Steps item={item} list={!(item.templateKey && runbooks?.[item.templateKey])} />
                      {item.templateKey ? runbooks?.[item.templateKey] : null}
                      {item.templateKey ? extras?.[item.templateKey] : null}
                      {item.done && item.doneAt ? (
                        <p className="data mt-1.5 text-caption text-text-tertiary">
                          {houseTime(item.doneAt, "d MMM yyyy, HH:mm")}
                          {item.doneByEmail ? ` · ${item.doneByEmail}` : ""}
                        </p>
                      ) : null}
                      {item.keptReason && !detail.completedAt ? (
                        <p className="mt-1 text-caption text-text-tertiary">
                          {item.keptReason === "retired"
                            ? "Done under a step the standard has since retired; kept as it was done."
                            : "Done under earlier words; the standard has since changed, and this keeps the words it was done under."}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>

                {/* A step from the handover standard is changed in Settings → Standards; the open handover follows. */}
                {editing === item.id || (item.templateKey && !item.accountId) ? null : (
                  <div className="-my-2.5 -mr-3 flex shrink-0">
                    <button type="button" onClick={() => setEditing(item.id)} aria-label={`Edit ${item.title}`} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text">
                      <Pencil className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm(`Remove “${item.title}” from this handover? The template and other handovers keep it.`)) run(() => removeHandoverItem(item.id));
                      }}
                      aria-label={`Remove ${item.title}`}
                      className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-danger"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </ListSection>
        );
      })}

      {adding ? (
        <section className="mb-8 rounded-card bg-surface p-4">
          <ItemEditor
            initial={{ title: "", why: "", group: "Incoming chair" }}
            busy={pending}
            onCancel={() => setAdding(false)}
            onSave={(value) => run(() => addHandoverItem(value), () => setAdding(false))}
          />
        </section>
      ) : (
        <Button variant="secondary" size="sm" className="mb-8 min-h-11" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> Add a step
        </Button>
      )}
    </>
  );
}

/** Every handover, the open one included, newest first: who to whom, when, and when each step was done. */
export function HandoverHistory({ history, openId }: { history: HandoverDetail[]; openId: string | null }) {
  if (history.length === 0) return null;
  return (
    <section aria-labelledby="handover-history" className="mt-4">
      <h2 id="handover-history" className="section-header mb-2 px-4">
        History
      </h2>
      <ul className="grid gap-2">
        {history.map((record) => (
          <li key={record.id}>
            <details className="group rounded-card bg-surface">
              <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
                <span className="text-body font-medium">
                  Br. {record.from.chair} → Br. {record.to.chair}
                </span>
                <span className="text-footnote text-text-secondary">
                  {record.from.term} → {record.to.term}
                </span>
                <span className="data ml-auto text-footnote text-text-secondary">
                  {record.complete && record.completedAt
                    ? `Complete ${houseTime(record.completedAt, "d MMM yyyy")}`
                    : `${record.id === openId ? "Open · " : ""}${record.done}/${record.total} done`}
                </span>
              </summary>
              <ol className="border-t border-hairline px-4 py-2">
                {record.items.map((item) => (
                  <li key={item.id} className="flex items-baseline gap-3 py-1.5 text-footnote">
                    <span aria-hidden className={cn("size-1.5 shrink-0 translate-y-[-1px] rounded-full", item.done ? "bg-ok" : "bg-text-tertiary")} />
                    <span className={cn("min-w-0 flex-1", !item.done && "text-text-secondary")}>{item.title}</span>
                    <span className="data shrink-0 text-text-tertiary">{item.doneAt ? houseTime(item.doneAt, "d MMM yyyy") : "Not done"}</span>
                  </li>
                ))}
              </ol>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

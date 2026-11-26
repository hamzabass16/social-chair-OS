"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, TriangleAlert } from "lucide-react";
import * as React from "react";

import { moveMetric, retireMetric, saveMetric, type MetricInput } from "@/app/(app)/analytics/metrics/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { compile, evaluate, formatResult, VARIABLES, type Format, type Input, type Variable } from "@/lib/formula";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Row = { id: string; name: string; formula: string; format: Format; retired: boolean };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

function Editor({
  row,
  sample,
  onDone,
}: {
  row: Row | null;
  sample: { name: string; inputs: Record<Variable, Input> } | null;
  onDone: () => void;
}) {
  const action = useAction();
  const [value, setValue] = React.useState<MetricInput>({ name: row?.name ?? "", formula: row?.formula ?? "", format: row?.format ?? "NUMBER" });
  const box = React.useRef<HTMLTextAreaElement>(null);
  const compiled = compile(value.formula);
  const preview = compiled.ok && sample ? evaluate(compiled.tree, sample.inputs) : null;

  function insert(name: Variable) {
    const el = box.current;
    const at = el?.selectionStart ?? value.formula.length;
    const next = `${value.formula.slice(0, at)}${name}${value.formula.slice(el?.selectionEnd ?? at)}`;
    setValue({ ...value, formula: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + name.length, at + name.length);
    });
  }

  return (
    <form
      className="grid gap-4 px-4 py-3 lg:grid-cols-[1fr_18rem]"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => saveMetric(row?.id ?? null, value), { onSuccess: onDone });
      }}
    >
      <div className="grid content-start gap-4">
        {action.error ? (
          <p role="alert" className="text-subhead text-danger">
            {action.error}
          </p>
        ) : null}
        <label className="grid gap-1 text-footnote text-text-secondary">
          Name
          <input className={field} value={value.name} maxLength={60} required onChange={(e) => setValue({ ...value, name: e.target.value })} />
        </label>
        <label className="grid gap-1 text-footnote text-text-secondary">
          Formula
          <textarea
            ref={box}
            className={cn(field, "data min-h-24 py-2")}
            value={value.formula}
            maxLength={300}
            required
            spellCheck={false}
            placeholder="revenue / approved"
            aria-describedby="formula-check"
            onChange={(e) => setValue({ ...value, formula: e.target.value })}
          />
        </label>
        <p id="formula-check" aria-live="polite" className="text-footnote">
          {!value.formula.trim() ? (
            <span className="text-text-secondary">Numbers, the variables listed, + − × ÷ and brackets.</span>
          ) : !compiled.ok ? (
            <span className="text-danger">{compiled.reason}</span>
          ) : sample && preview ? (
            <span className="text-text-secondary">
              {sample.name}: <span className="data text-text">{formatResult(preview, value.format)}</span>
              {preview.reason ? ` — ${preview.reason}` : ""}
              {preview.flagged ? " — flagged: built from a figure under a data-quality note." : ""}
            </span>
          ) : (
            <span className="text-text-secondary">Parses. No event to preview against yet.</span>
          )}
        </p>
        <div className="grid gap-1 text-footnote text-text-secondary">
          Shown as
          <Segmented
            label="Format"
            value={value.format}
            onChange={(format) => setValue({ ...value, format })}
            options={[
              { value: "NUMBER", label: "Number" },
              { value: "PERCENT", label: "Percentage" },
              { value: "CURRENCY", label: "Currency" },
            ]}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" className="min-h-11" disabled={action.pending || !compiled.ok}>
            Save
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </div>
      <aside aria-label="Variables" className="rounded-card border border-hairline">
        <p className="section-header px-3 pt-3">Variables</p>
        <ul className="max-h-96 overflow-y-auto py-1">
          {(Object.keys(VARIABLES) as Variable[]).map((name) => (
            <li key={name}>
              <button type="button" onClick={() => insert(name)} className="flex min-h-11 w-full items-baseline justify-between gap-2 px-3 text-left hover:bg-surface-2">
                <span className="data text-footnote text-text">{name}</span>
                <span className="text-right text-caption text-text-secondary">
                  {VARIABLES[name]}
                  {sample ? <span className="data block">{sample.inputs[name].value ?? "—"}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </form>
  );
}

/** Analytics → Custom metrics: define, edit, reorder and retire. */
export function MetricsScreen({ rows, sample }: { rows: Row[]; sample: { name: string; inputs: Record<Variable, Input> } | null }) {
  const action = useAction();
  const [editing, setEditing] = React.useState<{ row: Row | null } | null>(null);
  const live = rows.filter((row) => !row.retired);
  const retired = rows.filter((row) => row.retired);

  return (
    <>
      {action.error ? (
        <p role="alert" className="mb-4 flex gap-2 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {action.error}
        </p>
      ) : null}
      <ListSection
        header="Custom metrics"
        footer={`Shown as columns in the event comparison and on each event page.${sample ? ` The preview is against ${sample.name}, the most recent event.` : ""} Term totals run the formula on the term's summed inputs.`}
      >
        {live.length === 0 && !editing ? <p className="px-4 py-3 text-subhead text-text-secondary">None yet. Add one: a name, a formula, a format.</p> : null}
        {live.map((row, index) =>
          editing?.row?.id === row.id ? (
            <Editor key={row.id} row={row} sample={sample} onDone={() => setEditing(null)} />
          ) : (
            <div key={row.id} className="flex min-h-11 items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-body">{row.name}</span>
                <span className="data block truncate text-footnote text-text-secondary">{row.formula}</span>
              </span>
              <button type="button" aria-label={`Move ${row.name} up`} disabled={index === 0 || action.pending} onClick={() => void action.run(() => moveMetric(row.id, "up"))} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text disabled:opacity-30">
                <ArrowUp className="size-4" aria-hidden />
              </button>
              <button type="button" aria-label={`Move ${row.name} down`} disabled={index === live.length - 1 || action.pending} onClick={() => void action.run(() => moveMetric(row.id, "down"))} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text disabled:opacity-30">
                <ArrowDown className="size-4" aria-hidden />
              </button>
              <button type="button" aria-label={`Edit ${row.name}`} onClick={() => setEditing({ row })} className="flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text">
                <Pencil className="size-4" aria-hidden />
              </button>
              <Button variant="ghost" size="sm" className="-mr-3 min-h-11" disabled={action.pending} onClick={() => void action.run(() => retireMetric(row.id, true))}>
                Retire
              </Button>
            </div>
          ),
        )}
        {editing && editing.row === null ? (
          <Editor row={null} sample={sample} onDone={() => setEditing(null)} />
        ) : (
          <div className="px-4 py-2">
            <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setEditing({ row: null })}>
              <Plus className="size-4" aria-hidden /> Add a metric
            </Button>
          </div>
        )}
      </ListSection>
      {retired.length ? (
        <ListSection header={`Retired · ${retired.length}`}>
          {retired.map((row) => (
            <div key={row.id} className="flex min-h-11 items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-body text-text-secondary">{row.name}</span>
                <span className="data block truncate text-footnote text-text-tertiary">{row.formula}</span>
              </span>
              <Button variant="ghost" size="sm" className="-mr-3 min-h-11" disabled={action.pending} onClick={() => void action.run(() => retireMetric(row.id, false))}>
                Restore
              </Button>
            </div>
          ))}
        </ListSection>
      ) : null}
    </>
  );
}

import * as React from "react";

/**
 * A 44px numeric field in a grouped-list row. The description wraps — it is
 * where a default says where it came from, and a truncated source is no source.
 */
export function NumberRow({
  label,
  value,
  onChange,
  unit,
  step = 1,
  decimal = false,
  description,
  action,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  step?: number;
  decimal?: boolean;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="min-w-0 flex-1 text-body">
          {label}
        </label>
        <input
          id={id}
          type="number"
          inputMode={decimal ? "decimal" : "numeric"}
          min={0}
          step={step}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={description || action ? `${id}-d` : undefined}
          className="data h-11 w-28 shrink-0 rounded-md bg-surface-2 px-3 text-right text-body tabular-nums"
        />
        <span className="w-10 shrink-0 text-subhead text-text-secondary">{unit ?? ""}</span>
      </div>
      {description || action ? (
        <p id={`${id}-d`} className="mt-1.5 text-footnote text-text-secondary">
          {description}
          {action ? <> {action}</> : null}
        </p>
      ) : null}
    </div>
  );
}

import * as React from "react";

/** A native select at 44px, shaped as a list row. */
export function SelectRow({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  const id = React.useId();
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <label htmlFor={id} className="min-w-0 flex-1 text-body">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 max-w-[60%] shrink-0 truncate rounded-md bg-surface-2 px-3 text-body disabled:opacity-40"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

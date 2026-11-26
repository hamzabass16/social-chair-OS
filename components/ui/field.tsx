import * as React from "react";

import { cn } from "@/lib/utils";

/** Text field shaped as a grouped-list row: label left, input right. */
export function Field({
  label,
  className,
  ...props
}: React.ComponentProps<"input"> & { label: string }) {
  const id = React.useId();
  return (
    <div className="px-4 py-2.5">
      <div className="flex min-h-[2.5rem] items-center gap-3">
        <label
          htmlFor={id}
          className="w-28 shrink-0 text-body text-text-secondary"
        >
          {label}
        </label>
        <input
          id={id}
          className={cn(
            "min-w-0 flex-1 bg-transparent text-body text-text outline-none",
            "placeholder:text-text-tertiary",
            "disabled:opacity-40",
            className,
          )}
          {...props}
        />
      </div>
    </div>
  );
}

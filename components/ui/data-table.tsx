"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Desktop table. Sticky header, hover rows, sortable columns, tabular figures.
 * The mobile counterpart is the grouped inset list in ./list.tsx — the same
 * data, a different component, chosen by breakpoint.
 */

export type SortDirection = "asc" | "desc";

export function DataTable({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-x-auto rounded-card border border-hairline bg-surface",
        className,
      )}
    >
      <table className="w-full border-collapse text-subhead">{children}</table>
    </div>
  );
}

export function DataTableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="sticky top-0 z-10 bg-surface-2">
      <tr>{children}</tr>
    </thead>
  );
}

export function DataTableHeader({
  children,
  sortable,
  sorted,
  onSort,
  align = "left",
  width,
}: {
  children?: React.ReactNode;
  sortable?: boolean;
  sorted?: SortDirection | null;
  onSort?: () => void;
  align?: "left" | "right" | "center";
  width?: string;
}) {
  const alignment =
    align === "right"
      ? "text-right"
      : align === "center"
        ? "text-center"
        : "text-left";

  return (
    <th
      scope="col"
      style={width ? { width } : undefined}
      aria-sort={
        sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined
      }
      className={cn(
        "section-header border-b border-hairline px-4 py-2.5 whitespace-nowrap",
        alignment,
      )}
    >
      {sortable ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            // `uppercase` is not redundant: Preflight resets `text-transform`
            // to none on button, so a sortable header would otherwise render
            // mixed-case beside its uppercase non-sortable neighbours.
            "inline-flex items-center gap-1 rounded uppercase transition-colors hover:text-text",
            sorted && "text-text",
          )}
        >
          {children}
          {sorted === "asc" ? (
            <ArrowUp className="size-3" aria-hidden />
          ) : sorted === "desc" ? (
            <ArrowDown className="size-3" aria-hidden />
          ) : null}
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function DataTableRow({
  children,
  selected,
  onClick,
  className,
}: {
  children: React.ReactNode;
  selected?: boolean;
  onClick?: (event: React.MouseEvent) => void;
  className?: string;
}) {
  return (
    <tr
      onClick={onClick}
      data-selected={selected || undefined}
      className={cn(
        "border-b border-hairline last:border-b-0 transition-colors",
        onClick && "cursor-pointer",
        selected ? "bg-accent-subtle" : "hover:bg-surface-2",
        className,
      )}
    >
      {children}
    </tr>
  );
}

export function DataTableCell({
  children,
  align = "left",
  muted,
  mono,
  className,
}: {
  children?: React.ReactNode;
  align?: "left" | "right" | "center";
  muted?: boolean;
  mono?: boolean;
  className?: string;
}) {
  const alignment =
    align === "right"
      ? "text-right"
      : align === "center"
        ? "text-center"
        : "text-left";

  return (
    <td
      className={cn(
        "px-4 py-2.5",
        alignment,
        muted && "text-text-secondary",
        mono && "data",
        className,
      )}
    >
      {children}
    </td>
  );
}

/**
 * Square checkbox. The iOS switch is for settings; selection is a checkbox.
 *
 * Toggling is handled on click rather than change so the handler receives the
 * modifier keys — shift-click extends a range. The click is also kept from
 * reaching the row, which would open the editor instead of selecting.
 */
export function SelectionBox({
  checked,
  indeterminate,
  onToggle,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onToggle: (event: React.MouseEvent) => void;
  label: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate);
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      readOnly
      onClick={(event) => {
        event.stopPropagation();
        onToggle(event);
      }}
      className={cn(
        "size-4 shrink-0 cursor-pointer appearance-none rounded-[4px] border border-hairline bg-surface-2",
        "transition-colors",
        "checked:border-accent checked:bg-accent",
        "indeterminate:border-accent indeterminate:bg-accent",
        "hover:border-text-tertiary",
      )}
    />
  );
}

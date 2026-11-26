import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import * as React from "react";

import { cn } from "@/lib/utils";

/** Grouped inset list — the iOS Settings shape, and the right shape for most
 *  of this app's content. */
export function ListSection({
  header,
  footer,
  children,
  className,
}: {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mb-8", className)}>
      {header ? <h2 className="section-header mb-2 px-4">{header}</h2> : null}
      <div className="list-card overflow-hidden rounded-card bg-surface">
        {children}
      </div>
      {footer ? (
        <p className="mt-2 px-4 text-footnote text-text-secondary">{footer}</p>
      ) : null}
    </section>
  );
}

const rowBase =
  "flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-3 text-left text-body";

export function ListRow({
  label,
  detail,
  value,
  leading,
  trailing,
  className,
}: {
  label: React.ReactNode;
  detail?: React.ReactNode;
  value?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(rowBase, className)}>
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate">{label}</div>
        {detail ? (
          <div className="mt-0.5 text-footnote text-text-secondary">
            {detail}
          </div>
        ) : null}
      </div>
      {value ? (
        <div className="data shrink-0 text-subhead text-text-secondary">
          {value}
        </div>
      ) : null}
      {trailing}
    </div>
  );
}

export function ListLinkRow({
  href,
  label,
  detail,
  value,
  leading,
}: {
  href: Route;
  label: React.ReactNode;
  detail?: React.ReactNode;
  value?: React.ReactNode;
  leading?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        rowBase,
        "transition-colors duration-100 active:bg-surface-2",
      )}
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate">{label}</div>
        {detail ? (
          <div className="mt-0.5 text-footnote text-text-secondary">
            {detail}
          </div>
        ) : null}
      </div>
      {value ? (
        <span className="data shrink-0 text-subhead text-text-secondary">
          {value}
        </span>
      ) : null}
      <ChevronRight
        className="size-4 shrink-0 text-text-tertiary"
        aria-hidden
      />
    </Link>
  );
}

export function ListButtonRow({
  label,
  detail,
  value,
  leading,
  selected,
  onClick,
  type = "button",
  className,
}: {
  label: React.ReactNode;
  detail?: React.ReactNode;
  value?: React.ReactNode;
  leading?: React.ReactNode;
  selected?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        rowBase,
        "transition-colors duration-100 active:bg-surface-2",
        selected && "bg-accent-subtle",
        className,
      )}
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate">{label}</div>
        {detail ? (
          <div className="mt-0.5 text-footnote text-text-secondary">
            {detail}
          </div>
        ) : null}
      </div>
      {value ? (
        <span className="data shrink-0 text-subhead text-text-secondary">
          {value}
        </span>
      ) : null}
    </button>
  );
}

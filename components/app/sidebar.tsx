"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { DESKTOP_NAV, isCurrent } from "@/components/app/nav-items";
import { createPersistedFlag, usePersistedFlag } from "@/lib/browser-store";
import { APP_NAME } from "@/lib/chapter";
import { cn } from "@/lib/utils";

const collapseFlag = createPersistedFlag("sidebar-collapsed");

/** Desktop navigation. Hidden below 1024px, where the tab bar takes over. */
export function Sidebar({
  selectors,
  pendingRequests,
}: {
  selectors: React.ReactNode;
  /**
   * Access requests waiting on a decision, as a promise.
   *
   * The layout is deliberately streamed and awaits nothing but the session, so
   * a count that needed a query would put one back on the critical path. Only
   * the badge suspends; the sidebar renders immediately without it.
   */
  pendingRequests: Promise<number>;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = usePersistedFlag(collapseFlag);

  function toggle() {
    setCollapsed(!collapsed);
  }

  return (
    <aside
      className={cn(
        "hidden shrink-0 border-r border-hairline bg-surface lg:flex lg:flex-col",
        "sticky top-0 h-dvh transition-[width] duration-200 ease-out",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <div
        className={cn(
          "flex h-14 items-center border-b border-hairline",
          collapsed ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        {collapsed ? null : (
          <span className="section-header text-text">{APP_NAME}</span>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-surface-2 hover:text-text"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" aria-hidden />
          ) : (
            <PanelLeftClose className="size-4" aria-hidden />
          )}
        </button>
      </div>

      {collapsed ? null : (
        <div className="space-y-2 border-b border-hairline px-3 py-3">
          {selectors}
        </div>
      )}

      <nav aria-label="Sections" className="flex-1 overflow-y-auto p-2">
        <ul className="space-y-0.5">
          {DESKTOP_NAV.map(({ href, label, icon: Icon }) => {
            const current = isCurrent(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  title={collapsed ? label : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-subhead transition-colors",
                    collapsed && "justify-center px-0",
                    current
                      ? "bg-accent-subtle text-accent-text"
                      : "text-text-secondary hover:bg-surface-2 hover:text-text",
                  )}
                >
                  <Icon
                    className="size-[18px] shrink-0"
                    strokeWidth={current ? 2.2 : 1.8}
                    aria-hidden
                  />
                  {collapsed ? (
                    <span className="sr-only">{label}</span>
                  ) : (
                    <span className="truncate">{label}</span>
                  )}
                  {/*
                    Visible without nagging: a count, on the one row that leads
                    to the decision, and nothing at all when there is none.
                  */}
                  {href === "/more" ? (
                    <React.Suspense fallback={null}>
                      <PendingCount
                        value={pendingRequests}
                        className={collapsed ? "ml-0" : "ml-auto"}
                      />
                    </React.Suspense>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

/**
 * The waiting-requests count.
 *
 * Split out so `use()` suspends this and nothing else — the sidebar must not
 * wait on a query to paint.
 */
export function PendingCount({
  value,
  className,
}: {
  value: Promise<number>;
  className?: string;
}) {
  const count = React.use(value);
  if (count <= 0) return null;

  return (
    <span
      className={cn(
        "data rounded-full bg-accent-subtle px-1.5 py-0.5 text-caption text-accent-text",
        className,
      )}
    >
      {count}
      <span className="sr-only">
        {" "}
        access request{count === 1 ? "" : "s"} waiting
      </span>
    </span>
  );
}

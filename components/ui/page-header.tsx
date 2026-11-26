"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Phone: iOS large title, 34px, collapsing into the 17px nav bar on scroll. A
 * sentinel drives the swap so there is no scroll maths on the main thread.
 * Laptop: a static macOS-style page title. The collapsing nav bar is an iOS
 * idiom and does not belong on a desktop window.
 */
export function PageHeader({
  title,
  subtitle,
  action,
  help,
  navAction,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** Page-level action, shown beside the title. */
  action?: React.ReactNode;
  /** The ? that opens this page's section of the guide. */
  help?: React.ReactNode;
  /** Phone-only nav bar slot — the term selector lives in the sidebar on desktop. */
  navAction?: React.ReactNode;
}) {
  const sentinel = React.useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = React.useState(false);

  React.useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setCollapsed(!entry.isIntersecting),
      { threshold: 0, rootMargin: "-44px 0px 0px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        className={cn(
          "safe-top sticky top-0 z-30 backdrop-blur-xl transition-[background-color,border-color] duration-200 lg:hidden",
          collapsed
            ? "border-b border-hairline bg-[var(--nav-blur)]"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <div className="mx-auto flex h-11 max-w-2xl items-center justify-between gap-3 px-4">
          <span
            className={cn(
              "truncate text-body font-semibold transition-opacity duration-200",
              collapsed ? "opacity-100" : "opacity-0",
            )}
            aria-hidden={!collapsed}
          >
            {title}
          </span>
          <div className="shrink-0">{navAction}</div>
        </div>
      </div>

      <header className="mx-auto w-full max-w-2xl px-4 pt-2 pb-4 lg:max-w-content lg:px-8 lg:pt-8 lg:pb-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-large-title font-bold tracking-[-0.02em] text-balance lg:text-title-1">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-1 text-subhead text-text-secondary">{subtitle}</p>
            ) : null}
          </div>
          {action || help ? (
            <div className="flex shrink-0 items-start gap-1">
              {action}
              {help}
            </div>
          ) : null}
        </div>
      </header>
      <div ref={sentinel} aria-hidden />
    </>
  );
}

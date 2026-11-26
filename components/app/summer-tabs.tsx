"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const TABS: { href: Route; label: string }[] = [
  { href: "/summer", label: "Checklist" },
  { href: "/summer/ideas", label: "Ideas" },
  { href: "/summer/plan", label: "Plan" },
];

/** The three parts of Summertime Planning. Links, so each is a real URL. */
export function SummerTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Summertime Planning" className="mb-6 px-4 lg:px-0">
      <ul className="flex gap-1 rounded-[10px] bg-surface-2 p-1 lg:max-w-md">
        {TABS.map((tab) => {
          const current = pathname === tab.href;
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center rounded-md text-subhead transition-colors",
                  current ? "bg-surface text-text" : "text-text-secondary hover:text-text",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

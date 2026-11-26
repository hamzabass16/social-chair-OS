"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { MOBILE_TABS, isCurrent } from "@/components/app/nav-items";
import { cn } from "@/lib/utils";

/** Phone navigation. Replaced by the sidebar at 1024px. */
export function TabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Sections"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-[var(--nav-blur)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto flex max-w-2xl">
        {MOBILE_TABS.map(({ href, label, icon: Icon }) => {
          const current = isCurrent(pathname, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 pt-2 pb-2 transition-colors duration-100",
                  current ? "text-accent-text" : "text-text-tertiary",
                )}
              >
                <Icon
                  className="size-6"
                  strokeWidth={current ? 2.2 : 1.8}
                  aria-hidden
                />
                <span className="text-[0.625rem] leading-none font-medium">
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

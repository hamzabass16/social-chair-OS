"use client";

import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { guideAnchorFor, guideHref } from "@/lib/guide";

/** The ? beside a page's title: that page's section of the guide. */
export function GuideLink() {
  const anchor = guideAnchorFor(usePathname());
  if (!anchor) return null;
  return (
    <Link
      href={guideHref(anchor) as never}
      aria-label="What this page is for, in the guide"
      title="What this page is for"
      className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-text-tertiary transition-colors hover:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-text)]"
    >
      <CircleHelp className="size-5" aria-hidden />
    </Link>
  );
}

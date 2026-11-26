"use client";

import { Check, ChevronDown } from "lucide-react";
import * as React from "react";

import { setViewedTerm } from "@/app/actions/term";
import { ListButtonRow } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { cn, haptic } from "@/lib/utils";

export type TermOption = {
  id: string;
  label: string;
  isActive: boolean;
  socialChairName: string | null;
};

/** Past years are viewable read-only. The active term is where work happens. */
export function TermSelector({
  terms,
  viewedTermId,
  fullWidth,
}: {
  terms: TermOption[];
  viewedTermId: string;
  fullWidth?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const viewed = terms.find((term) => term.id === viewedTermId);

  function choose(id: string) {
    haptic();
    setOpen(false);
    startTransition(() => {
      void setViewedTerm(id);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        className={cn(
          "flex items-center gap-1 rounded-md text-footnote text-text-secondary transition-colors disabled:opacity-50",
          fullWidth
            ? "w-full justify-between border border-hairline bg-surface-2 px-3 py-2 hover:border-text-tertiary hover:text-text"
            : "px-2 py-1 active:bg-surface-2",
        )}
      >
        <span className="data truncate">{viewed?.label ?? "No term"}</span>
        {viewed && !viewed.isActive ? (
          <span className="ml-1 shrink-0 text-caption text-text-tertiary">
            past
          </span>
        ) : null}
        <ChevronDown className="size-3.5 shrink-0" aria-hidden />
      </button>

      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Term"
        description="Past terms are read-only."
      >
        <div className="list-card overflow-hidden rounded-card bg-surface-2">
          {terms.map((term) => (
            <ListButtonRow
              key={term.id}
              label={term.label}
              detail={
                term.socialChairName
                  ? `Br. ${term.socialChairName}${term.isActive ? "" : " · past"}`
                  : term.isActive
                    ? "Active"
                    : "Past"
              }
              selected={term.id === viewedTermId}
              onClick={() => choose(term.id)}
              value={
                term.id === viewedTermId ? (
                  <Check className="size-4 text-accent-text" aria-hidden />
                ) : undefined
              }
            />
          ))}
        </div>
      </Sheet>
    </>
  );
}

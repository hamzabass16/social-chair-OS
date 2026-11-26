"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/utils";

/**
 * The draft of the outgoing chair's Footprints row, one block per column, each
 * with a copy button. Pasted into the Doc by hand: the Manual keeps it.
 */
export function FootprintDraft({
  footprint,
  unfinished,
  counts,
}: {
  footprint: string;
  unfinished: string;
  counts: { footprint: number; unfinished: number };
}) {
  const [copied, setCopied] = React.useState<string | null>(null);
  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      haptic();
      setCopied(label);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // Refused: the text is selectable below.
    }
  }
  const block = (label: string, text: string, count: number, empty: string) => (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="section-header">
          {label} · {count}
        </p>
        {text ? (
          <Button variant="ghost" size="sm" className="min-h-11" onClick={() => void copy(label, text)}>
            {copied === label ? "Copied" : "Copy"}
          </Button>
        ) : null}
      </div>
      {text ? (
        <pre className="data mt-1 max-h-48 overflow-auto rounded-md bg-surface-2 p-3 text-footnote whitespace-pre-wrap select-all">
          {text}
        </pre>
      ) : (
        <p className="mt-1 text-footnote text-text-secondary">{empty}</p>
      )}
    </div>
  );
  return (
    <div className="mt-2 rounded-md border border-hairline p-3">
      <p className="text-footnote text-text-secondary">Drafted from this term&apos;s ideas board. Edit it in the Doc as you like.</p>
      {block("Your Unique Footprint", footprint, counts.footprint, "No idea was marked done this term. Mark what you finished on the ideas board first.")}
      {block("Unfinished Projects", unfinished, counts.unfinished, "Nothing planned or in progress is left over.")}
    </div>
  );
}

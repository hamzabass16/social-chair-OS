"use client";

import { ChevronDown, ChevronUp, ExternalLink, Search, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import * as React from "react";

import { cn } from "@/lib/utils";

type Heading = { id: string; text: string; level: number };
type Annotation = { headingId: string; href: string; label: string };

/**
 * A mirrored Drive document. Read-only by design — the Doc is the editing
 * medium, so there is no editing affordance anywhere on this page.
 */
export function ReferenceDocument({
  html,
  headings,
  annotations,
  statedUpdate,
  source,
  driveHref,
  syncedLabel,
  syncError,
}: {
  html: string;
  headings: Heading[];
  annotations: Annotation[];
  statedUpdate: string | null;
  source: "drive" | "repo";
  driveHref: string;
  /** "3 hours ago", computed on the server. Null when never synced. */
  syncedLabel: string | null;
  /**
   * The last sync's failure, as a sentence written for the chair. Always a
   * `SyncError` message by construction — never an exception or API body.
   */
  syncError: string | null;
}) {
  const [query, setQuery] = React.useState("");
  // Which match the reader is on. Moved by Enter and the arrows, never by an
  // effect — resetting it on query change happens in the change handler.
  const [activeIndex, setActiveIndex] = React.useState(0);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const marksRef = React.useRef<HTMLElement[]>([]);

  // Derived, not stored: counting from the source text avoids setting state
  // inside the highlighting effect, which would cascade a second render.
  const plainText = React.useMemo(
    () => html.replace(/<[^>]+>/g, " ").toLowerCase(),
    [html],
  );
  const needle = query.trim();
  const matches = React.useMemo(() => {
    if (needle.length < 2) return null;
    return plainText.split(needle.toLowerCase()).length - 1;
  }, [plainText, needle]);

  // Highlight in place rather than filtering: the Manual is one long document
  // and hiding non-matching sections would destroy its structure.
  React.useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;

    body.querySelectorAll("mark[data-find]").forEach((mark) => {
      mark.replaceWith(document.createTextNode(mark.textContent ?? ""));
    });
    body.normalize();

    if (needle.length < 2) return;

    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const targets: Text[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.nodeValue?.toLowerCase().includes(needle.toLowerCase())) {
        targets.push(node);
      }
    }

    const found: HTMLElement[] = [];
    for (const node of targets) {
      const value = node.nodeValue ?? "";
      const lower = value.toLowerCase();
      const index = lower.indexOf(needle.toLowerCase());
      if (index === -1) continue;
      const after = node.splitText(index);
      after.splitText(needle.length);
      const mark = document.createElement("mark");
      mark.dataset.find = "1";
      mark.textContent = after.nodeValue;
      after.replaceWith(mark);
      found.push(mark);
    }

    marksRef.current = found;
  }, [needle, html]);

  // Move to the active match. Highlighting alone is not finding: on a document
  // this long the match is almost always below the fold.
  React.useEffect(() => {
    const marks = marksRef.current;
    marks.forEach((mark, index) => {
      mark.dataset.active = index === activeIndex ? "1" : "0";
    });
    marks[activeIndex]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeIndex, needle, html]);

  function step(delta: number) {
    const total = marksRef.current.length;
    if (total === 0) return;
    setActiveIndex((current) => (current + delta + total) % total);
  }

  return (
    <div className="lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
      <aside className="mb-6 lg:sticky lg:top-6 lg:mb-0 lg:self-start">
        <div className="rounded-card border border-hairline bg-surface p-4">
          <a
            href={driveHref}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-subhead text-accent-text transition-colors hover:underline"
          >
            <ExternalLink className="size-4 shrink-0" aria-hidden />
            Edit in Drive
          </a>
          <p className="mt-2 text-caption text-text-secondary">
            Read-only here, and without the document&apos;s images — open it in
            Drive to see those. Drive is the editing medium.
          </p>
          {/*
            Freshness comes from the sync, not from the document. The "Last
            Updated" line is the document describing itself — a date an Apps
            Script maintains, which keeps reading as current after the script
            stops running. The sync time is evidence; the stated date is a
            claim, so it sits second and says so.
          */}
          <p className="data mt-3 border-t border-hairline pt-3 text-caption text-text-tertiary">
            {source === "drive"
              ? (syncedLabel ? `From Drive · ${syncedLabel}` : "From Drive")
              : "From the repository mirror — not yet synced"}
            {statedUpdate ? (
              <>
                <br />
                Document says updated {statedUpdate}
              </>
            ) : null}
          </p>
        </div>

        {/*
          The staleness banner. Shows only when the last attempt failed; the
          copy above is still the last good one, which is the point. The text
          is written for the chair by the sync itself and never carries an
          exception, a Google response, or the key.
        */}
        {syncError ? (
          <p
            role="status"
            className="mt-4 rounded-card border border-warn/40 bg-warn/10 px-3 py-2.5 text-footnote text-warn"
          >
            Last sync failed. {syncError}
          </p>
        ) : null}

        <label className="mt-4 flex items-center gap-2 rounded-card border border-hairline bg-surface px-3 py-2">
          <Search className="size-4 shrink-0 text-text-tertiary" aria-hidden />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              step(event.shiftKey ? -1 : 1);
            }}
            placeholder="Search this document"
            aria-label="Search this document"
            className="w-full bg-transparent text-subhead outline-none placeholder:text-text-tertiary"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
              setQuery("");
              setActiveIndex(0);
            }}
              aria-label="Clear search"
              className="shrink-0 text-text-tertiary hover:text-text"
            >
              <X className="size-4" aria-hidden />
            </button>
          ) : null}
        </label>
        {matches !== null ? (
          <div className="mt-2 flex items-center gap-2 px-1">
            <p className="data text-caption text-text-secondary">
              {matches === 0
                ? "No matches"
                : `${Math.min(activeIndex + 1, matches)} of ${matches}`}
            </p>
            {matches > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label="Previous match"
                  className="ml-auto rounded p-1 text-text-tertiary transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <ChevronUp className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label="Next match"
                  className="rounded p-1 text-text-tertiary transition-colors hover:bg-surface-2 hover:text-text"
                >
                  <ChevronDown className="size-4" aria-hidden />
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {headings.length > 0 ? (
          <nav
            aria-label="Contents"
            className="mt-4 hidden max-h-[60vh] overflow-y-auto lg:block"
          >
            <p className="section-header mb-2 px-1">Contents</p>
            <ul className="space-y-0.5">
              {headings.map((heading) => (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    className={cn(
                      "block truncate rounded px-1 py-1 text-footnote text-text-secondary transition-colors hover:text-text",
                      heading.level === 3 && "pl-4",
                    )}
                  >
                    {heading.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </aside>

      <div className="min-w-0">
        {annotations.length > 0 ? (
          <div className="mb-6 space-y-2">
            {annotations.map((annotation) => (
              <Link
                key={annotation.headingId}
                href={annotation.href as Route}
                className="flex items-center gap-2 rounded-card border border-accent/30 bg-accent-subtle px-4 py-2.5 text-subhead transition-colors hover:border-accent"
              >
                <span className="text-accent-text">{annotation.label}</span>
                <span className="ml-auto text-caption text-text-secondary">
                  the app is authoritative here
                </span>
              </Link>
            ))}
          </div>
        ) : null}

        <div
          ref={bodyRef}
          className="reference-body"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  );
}

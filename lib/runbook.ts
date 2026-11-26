/*
 * A runbook in docs/, split at its "## " headings so the app can show each part
 * inside the handover item where it is done — from the same file the repository
 * keeps, so there is one text. A part's heading names who does it:
 * "Part A — Outgoing chair: before leaving". Pure: `npm run check:manual`
 * walks the Vercel runbook with it.
 */

import { slug } from "./slug";

export type Who = "outgoing" | "incoming" | "both";

/** A handover step's link to a runbook in docs/: the file, and the section it names if any. */
export function runbookLink(href: string | null | undefined) {
  const match = href?.match(/^docs\/([\w-]+\.md)(?:#([\w-]+))?$/);
  return match ? { file: `docs/${match[1]}`, anchor: match[2] ?? null } : null;
}

export type RunbookSection = {
  /** "Part A — Outgoing chair: before leaving", or a plain heading. */
  title: string;
  /** What a link names it by: "part-a" for a part, the heading's slug otherwise. */
  anchor: string;
  /** "A" for a part, null for a section that is not one. */
  part: string | null;
  /** Who does it, from the heading; null when the heading does not say. */
  who: Who | null;
  /** The part's job, after the heading's colon: "before leaving". */
  task: string;
  /** What follows the heading, up to the next one. */
  markdown: string;
};

function whoOf(title: string): Who | null {
  const role = title.split("—")[1]?.split(":")[0]?.trim().toLowerCase();
  if (role === "outgoing chair") return "outgoing";
  if (role === "incoming chair") return "incoming";
  if (role === "both chairs") return "both";
  return null;
}

export function splitRunbook(markdown: string): { intro: string; sections: RunbookSection[] } {
  const intro: string[] = [];
  const sections: (Omit<RunbookSection, "markdown"> & { lines: string[] })[] = [];
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      const title = heading[1];
      const part = title.match(/^Part ([A-Z])\b/)?.[1] ?? null;
      sections.push({
        title,
        anchor: part ? `part-${part.toLowerCase()}` : slug(title),
        part,
        who: whoOf(title),
        task: title.split(":").slice(1).join(":").trim(),
        lines: [],
      });
    } else if (/^#\s/.test(line)) {
      continue; // The document's own title: the item already has one.
    } else {
      (sections.at(-1)?.lines ?? intro).push(line);
    }
  }
  return {
    intro: intro.join("\n").trim(),
    sections: sections.map(({ lines, ...section }) => ({ ...section, markdown: lines.join("\n").trim() })),
  };
}

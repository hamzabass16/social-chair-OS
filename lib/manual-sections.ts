import { createHash } from "node:crypto";

import { MANUAL_EDITS } from "@/lib/sync-notes";

/*
 * The Manual's sections the app holds the working copy of, found by heading
 * text and hashed, so a sync can tell when one changed and Sync review can say so. Pure, so
 * `npm run check:manual` walks it on the mirror.
 *
 * **The hash ignores formatting noise.** Drive's export escapes punctuation
 * differently from one export to the next — a `$` has become `\$` with no
 * edit behind it — so escapes, emphasis and whitespace are
 * normalised away before hashing. Only a change in the words is a change.
 */

export type SeededSection = {
  key: string;
  /** As Sync review says it: "The Manual's {label} section changed". */
  label: string;
  /** Headings that open the section, matched without emphasis; it runs to the next heading of the same or higher level. */
  from: RegExp;
  /** Optionally narrower: only lines matching this. */
  lines?: RegExp;
  /** Optionally shorter: stop at the first heading matching this. */
  until?: RegExp;
};

export const SEEDED_SECTIONS: SeededSection[] = [
  {
    key: "task-templates",
    label: "runway",
    from: /^planned event timeline$/i,
  },
  {
    key: "event-day",
    label: "event-day checks",
    from: /^t−0 · .*event day timeline$/i,
  },
  {
    key: "risk-calls",
    label: "risk calls",
    from: /^risk management & safety$/i,
  },
  {
    key: "shifts",
    label: "shift times",
    from: /^job structure & roster$/i,
    lines: /shifts?:/i,
  },
  {
    key: "summer-checklist",
    label: "summer steps",
    from: /^phase 0: pre-rush season planning$/i,
    // The calendar and the year's figures below it change every year by design.
    until: /^annual party calendar$/i,
  },
  {
    key: "handover",
    label: "handover steps",
    from: /^handing over the role$/i,
  },
];

/** A heading line: its level and its text without emphasis, anchors or escapes. */
function heading(line: string) {
  const match = line.match(/^(#{1,6})\s+(.*)$/);
  if (!match) return null;
  const text = match[2]
    .replace(/\{#[^}]*\}/g, "")
    .replace(/[*_\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return { level: match[1].length, text };
}

/** The section's lines, or null when its heading is not in the document. */
export function sectionOf(markdown: string, section: Pick<SeededSection, "from" | "lines" | "until">): string | null {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => {
    const h = heading(line);
    return h !== null && section.from.test(h.text);
  });
  if (start === -1) return null;
  const level = heading(lines[start])!.level;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const h = heading(line);
    if (h && (h.level <= level || section.until?.test(h.text))) break;
    body.push(line);
  }
  const kept = section.lines ? body.filter((line) => section.lines!.test(line)) : body;
  return kept.join("\n");
}

/**
 * The note a chair keeps under each of these headings: about the section, not
 * part of it, so pasting it is never a change.
 */
export const OWNED_NOTE = /^\W*the\s+app\s+holds\s+the\s+working\s+version/i;

/**
 * The words, without the formatting Drive's export varies from one day to the
 * next or a chair changes without changing the meaning: escapes, emphasis,
 * code marks, heading anchors and levels, list markers and numbering, a table's
 * separator row, blank lines and whitespace.
 */
export function normalise(text: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => !OWNED_NOTE.test(line.replace(/[\\*_]/g, "")))
    .filter((line) => !/^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-*:?\s*$/.test(line))
    .map((line) =>
      line
        .replace(/\{#[^}]*\}/g, "")
        .replace(/^\s*#{1,6}\s+/, "")
        .replace(/^\s*(?:[-+•]|\d+[.)])\s+/, ""),
    )
    .join(" ")
    .replace(/\\/g, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function sectionHash(markdown: string, section: SeededSection): string | null {
  const text = sectionOf(markdown, section);
  if (text === null) return null;
  return createHash("sha256").update(normalise(text), "utf8").digest("hex");
}

/** A text's words as the fingerprints compare them, with a link read as its words: Drive turns a pasted name into a link. */
export const comparable = (text: string) => normalise(text.replace(/\\?\[([^\]]*?)\\?\]\([^)]*\)/g, "$1"));

/** Where a line differs from the Manual's closest one: each run of words the Manual has, and what it should read, after the words before it. */
export type WordChange = { after: string; manual: string; expected: string };

/** The word runs that differ between the Manual's line and the expected one, by longest common subsequence. */
export function wordChanges(found: string, expected: string): WordChange[] {
  const a = found.split(" ").filter(Boolean);
  const b = expected.split(" ").filter(Boolean);
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const changes: WordChange[] = [];
  let i = 0;
  let j = 0;
  let same: string[] = [];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      same.push(a[i]);
      i++;
      j++;
      continue;
    }
    const manual: string[] = [];
    const wanted: string[] = [];
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) {
      if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) manual.push(a[i++]);
      else wanted.push(b[j++]);
    }
    changes.push({ after: same.slice(-3).join(" "), manual: manual.join(" "), expected: wanted.join(" ") });
    same = [];
  }
  return changes;
}

/** The Manual's line most like this one, if it shares at least half its words. */
function closestLine(manualLines: string[], line: string) {
  const words = line.split(" ").length;
  let best: { text: string; shared: number } | null = null;
  for (const candidate of manualLines) {
    const changes = wordChanges(candidate, line);
    const shared = words - changes.reduce((n, change) => n + (change.expected ? change.expected.split(" ").length : 0), 0);
    if (!best || shared > best.shared) best = { text: candidate, shared };
  }
  return best && best.shared * 2 >= words ? best.text : null;
}

/**
 * The Manual edits still to make. An edit is made once its old wording is gone
 * and every line of its new text is in the Manual, compared as the fingerprints
 * compare (list markers, emphasis, whitespace and links aside). While the old
 * wording is there, the whole text is owed. Once it is gone, a line close to
 * the expected one is owed only as the words that differ; a line with nothing
 * close is owed whole.
 */
export type OwedEdit = (typeof MANUAL_EDITS)[number] & { differs: { line: string; changes: WordChange[] | null }[] | null };

export function owedEdits(manual: string): OwedEdit[] {
  const text = comparable(manual);
  const manualLines = manual.split(/\r?\n/).map(comparable).filter(Boolean);
  return MANUAL_EDITS.flatMap((edit): OwedEdit[] => {
    if (text.includes(comparable(edit.find))) return [{ ...edit, differs: null }];
    if (edit.text === null) return [];
    const differs = edit.text
      .split("\n")
      .filter((line) => !text.includes(comparable(line)))
      .map((line) => {
        const found = closestLine(manualLines, comparable(line));
        return { line, changes: found ? wordChanges(found, comparable(line)) : null };
      });
    return differs.length ? [{ ...edit, differs }] : [];
  });
}

/** Every section a change can be recorded in: the ones the app holds, and Teardown, where the runway's lines after the party go. */
const RECORDED_IN: Pick<SeededSection, "key" | "from" | "until">[] = [...SEEDED_SECTIONS, { key: "teardown", from: /^teardown$/i }];

/**
 * Whether the Manual's section has a line with this title, compared without
 * formatting or case. The app's title for a step is not always the Manual's
 * wording: without a match, a change is written as an addition.
 */
export function lineInManual(markdown: string, sectionKey: string, title: string) {
  const section = RECORDED_IN.find((candidate) => candidate.key === sectionKey);
  const text = section ? sectionOf(markdown, { from: section.from, until: section.until }) : null;
  const wanted = normalise(title).toLowerCase();
  return text !== null && wanted !== "" && normalise(text).toLowerCase().includes(wanted);
}

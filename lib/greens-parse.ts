/*
 * The Greens, read from its Drive export. Pure. The export is bare lines —
 * a title, a line or two of prose, then one nickname per line — so a name is a
 * short line that is not a heading and does not read as a sentence.
 *
 * Nothing read here is used until an ADMIN approves it: the source mixes usable
 * names with entries that must never be an AP password.
 */

/** Lower-case, single-spaced: the identity a resync matches on. */
export function normaliseGreen(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const MAX_WORDS = 6;

/**
 * `title` is the document's own title, from the document registry: the export
 * opens with it, and it is not a name.
 */
export function parseGreens(markdown: string, title?: string): string[] {
  const names = new Map<string, string>();
  const skip = title ? normaliseGreen(title) : null;
  for (const raw of markdown.split(/\r?\n/)) {
    // Headings, and a line bold throughout, are titles, not names.
    if (/^\s*#/.test(raw) || /^\s*\*\*[^*]+\*\*\s*$/.test(raw)) continue;
    const line = raw
      .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
      .replace(/\\/g, "")
      .replace(/[*_]/g, "")
      .trim();
    if (!line) continue;
    // Prose: long, or ends as a sentence or a lead-in.
    if (line.split(/\s+/).length > MAX_WORDS || /[.:;!?]$/.test(line)) continue;
    const key = normaliseGreen(line);
    if (key === skip) continue;
    if (!names.has(key)) names.set(key, line);
  }
  return [...names.values()];
}

/** Below this, an export is a broken read, not a short list. */
export const MIN_GREENS = 10;

export function validateGreensSync(names: string[], inSourceBefore: number): { ok: true } | { ok: false; reason: string } {
  if (names.length < MIN_GREENS) {
    return { ok: false, reason: `Read ${names.length} names from The Greens; a real list has dozens. Kept the last list.` };
  }
  if (inSourceBefore > 0 && names.length < inSourceBefore / 2) {
    return {
      ok: false,
      reason: `Read ${names.length} names from The Greens where the last sync read ${inSourceBefore}. Kept the last list; if the doc was really cut, approve or deny what remains.`,
    };
  }
  return { ok: true };
}

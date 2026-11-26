/*
 * `docs/CHANGELOG.md`: one line per change a chair would notice, under the day
 * it shipped. A returning operator is shown the lines after he last looked.
 * Pure, so the tour and its check share it.
 */

export const CHANGELOG_FILE = "docs/CHANGELOG.md";

export type ChangelogEntry = { date: string; text: string };

/** Each "- " line under a "## YYYY-MM-DD" heading, newest first as written. */
export function parseChangelog(markdown: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  let date: string | null = null;
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const heading = line.match(/^##\s+(\d{4}-\d{2}-\d{2})\s*$/);
    if (heading) date = heading[1];
    else if (date && /^-\s+/.test(line)) entries.push({ date, text: line.replace(/^-\s+/, "").trim() });
    // A bullet wrapped onto indented lines is one entry.
    else if (date && /^\s+\S/.test(line) && entries.at(-1)?.date === date) entries[entries.length - 1].text += ` ${line.trim()}`;
  }
  return entries;
}

/**
 * The lines shipped on or after a house day, "YYYY-MM-DD": the day of the last
 * visit counts, since a line added later that day is otherwise missed. Seeing a
 * line twice is harmless; missing one is not.
 */
export const entriesSince = (entries: ChangelogEntry[], day: string) => entries.filter((entry) => entry.date >= day);

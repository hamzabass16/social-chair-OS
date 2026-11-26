/*
 * The job posts, read from the Manual's Job Structure & Roster tables — the
 * only place a post is ever edited. Pure; the seed is the fallback. A sync
 * replaces the templates new events are created from; an event already
 * created keeps the posts it was staffed on.
 *
 * Guarded like the equipment parser: columns by header text, a table that
 * loses its header or all its rows fails loudly, and a parse that finds fewer
 * posts than the last good copy while the Manual did not shrink is refused.
 */

import { parseHeadcount } from "./headcount";

export type ParsedPost = {
  area: string;
  name: string;
  /** The minimum: 0 when the Manual's condition lets the post go unfilled. */
  brothersRequired: number;
  brothersMax: number;
  /** The Manual's own condition, as written: "4 at close", "if needed". */
  brothersNote: string;
  description: string;
  appliesTo: "PARTY" | "DARTY";
};

export type JobPostParse = { ok: true; posts: ParsedPost[] } | { ok: false; reason: string };

const clean = (text: string) =>
  text
    .replace(/\\/g, "")
    .replace(/\*\*/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

function cells(line: string) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}

/** The table after the first heading matching `title`, as header-keyed rows. */
function tableAfter(lines: string[], title: RegExp) {
  const at = lines.findIndex((line) => /^#{1,6}\s/.test(line) && title.test(clean(line)));
  if (at === -1) return null;
  for (let i = at + 1; i < lines.length; i++) {
    if (/^#{1,6}\s/.test(lines[i])) return null;
    if (!lines[i].trim().startsWith("|")) continue;
    const header = cells(lines[i]).map((cell) => clean(cell).toLowerCase());
    const rows: string[][] = [];
    for (const line of lines.slice(i + 2)) {
      if (!line.trim().startsWith("|")) break;
      rows.push(cells(line));
    }
    return { header, rows };
  }
  return null;
}

/** "2 (4 at close)", "1-2", "1, if needed": the first number is the standing requirement. */

export function parseJobPosts(markdown: string): JobPostParse {
  const lines = markdown.split(/\r?\n/);
  const posts: ParsedPost[] = [];
  const tables = [
    { type: "PARTY" as const, title: /for parties/i },
    { type: "DARTY" as const, title: /for darties/i },
  ];
  for (const { type, title } of tables) {
    const table = tableAfter(lines, title);
    const label = type === "PARTY" ? "party" : "darty";
    if (!table) return { ok: false, reason: `The Manual's ${label} job table was not found.` };
    const col = {
      area: table.header.findIndex((cell) => cell === "area"),
      post: table.header.findIndex((cell) => cell === "post" || cell === "job"),
      count: table.header.findIndex((cell) => cell.includes("brothers")),
      description: table.header.findIndex((cell) => cell.startsWith("description")),
    };
    if (col.post < 0 || col.count < 0 || col.description < 0) {
      return { ok: false, reason: `The Manual's ${label} job table lost its Post, number of brothers, or Description column.` };
    }
    let found = 0;
    for (const row of table.rows) {
      const name = clean(row[col.post] ?? "");
      // A range or a condition is kept whole: "1-2" is 1 to 2, "1, if needed" is 0 to 1.
      const count = parseHeadcount(clean(row[col.count] ?? ""));
      if (!name || count === null) continue;
      found++;
      posts.push({
        area: col.area >= 0 ? clean(row[col.area] ?? "") || "General" : "",
        name,
        brothersRequired: count.min,
        brothersMax: count.max,
        brothersNote: count.note,
        description: clean(row[col.description] ?? ""),
        appliesTo: type,
      });
    }
    if (found === 0) return { ok: false, reason: `The Manual's ${label} job table has no rows the app can read.` };
  }

  /*
   * The darty table has no Area column. A darty post takes the area of the
   * party post it matches — by name, then by its first word — so the roster
   * groups it with its kind. "Hallway guard" is Inside; "DJ guard" is
   * Security. With no match it is its own group.
   */
  const party = posts.filter((post) => post.appliesTo === "PARTY");
  for (const post of posts) {
    if (post.area) continue;
    const exact = party.find((candidate) => candidate.name.toLowerCase() === post.name.toLowerCase());
    const word = post.name.split(" ")[0].toLowerCase();
    const near = party.find((candidate) => candidate.name.toLowerCase().split(/\s+/).includes(word));
    post.area = exact?.area ?? near?.area ?? "Darty";
  }
  return { ok: true, posts };
}

/** Refuses a parse that lost posts while the Manual did not get shorter. */
export function validateJobPostSync(next: string, previous: string | null): JobPostParse {
  const parsed = parseJobPosts(next);
  if (!parsed.ok || !previous) return parsed;
  const before = parseJobPosts(previous);
  if (before.ok && parsed.posts.length < before.posts.length && next.length >= previous.length) {
    return {
      ok: false,
      reason: `Read ${parsed.posts.length} job posts where the last good copy had ${before.posts.length}, and the Manual did not shrink. Kept the last posts.`,
    };
  }
  return parsed;
}

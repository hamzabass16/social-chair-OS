import { format, parseISO } from "date-fns";

import { riskCallText } from "@/lib/seed-data/risk-calls";
import { formatHeadcount } from "@/lib/headcount";

/**
 * Plain text formatted for a Messenger group chat.
 *
 * Messenger strips markdown and renders tables as garbage, so this is spaced
 * text and nothing else — no pipes, no asterisks, no headers that rely on
 * styling to be legible.
 *
 * Compact is the default and runs a few hundred characters. With descriptions
 * on it runs to several thousand: Messenger will take it, but a wall of text in
 * a group chat is worse than useless, so full is a deliberate choice, mainly
 * useful once a term while brothers are learning the posts.
 */
export type ExportPost = {
  area: string;
  name: string;
  brothersRequired: number;
  brothersMax: number;
  brothersNote: string;
  description: string | null;
  /** Assigned names per shift, in shift order. */
  byShift: string[][];
};

export type ExportInput = {
  eventName: string;
  eventDate: string;
  eventType: "PARTY" | "DARTY";
  shiftLabels: string[];
  shiftTimes: string[];
  posts: ExportPost[];
  withDescriptions: boolean;
  /** Appended to every export, compact and full: the one channel every brother reads. */
  riskCalls: { key: string; call: string; meaning: string; action: string }[];
};

/** One line per call. Cover Cover Cover carries its guests-may-leave line. */
export function riskCallLines(calls: ExportInput["riskCalls"]) {
  return calls.map((call) => `${call.call.toUpperCase()} — ${call.meaning.toLowerCase()}. ${riskCallText(call)}`);
}

/** Coat check goes to four at close; the Manual makes that a note, not a shift. */
/** A note the Manual gives in a post's description rather than its count. */
const POST_NOTES: Record<string, string> = {
  "Hallway guard": "30-min rotation",
};

/** "1–2", "2 · 4 at close", "0–1 · if needed", and any description note: null for a plain 1. */
export function postCountNote(post: Pick<ExportPost, "name" | "brothersRequired" | "brothersMax" | "brothersNote">) {
  const count = post.brothersRequired === 1 && post.brothersMax === 1 && !post.brothersNote ? null : formatHeadcount({ min: post.brothersRequired, max: post.brothersMax, note: post.brothersNote });
  const extra = POST_NOTES[post.name];
  return [count, extra].filter(Boolean).join(" · ") || null;
}

export function buildRosterExport(input: ExportInput) {
  const lines: string[] = [];

  const date = format(parseISO(input.eventDate), "EEE d MMM");
  lines.push(`${input.eventName.toUpperCase()} — ${date}`);

  const shiftLine = input.shiftLabels
    .map((label, index) => `${label}: ${input.shiftTimes[index]}`)
    .join(" | ");
  lines.push(shiftLine);

  let area = "";
  for (const post of input.posts) {
    if (post.area !== area) {
      area = post.area;
      lines.push("");
      lines.push(`— ${area.toUpperCase()} —`);
    }

    const note = postCountNote(post);
    const label = note ? `${post.name} (${note})` : post.name;

    const assigned = post.byShift
      .map((names) => (names.length > 0 ? names.join(", ") : "—"))
      .join(" | ");

    lines.push(`${label}: ${assigned}`);

    if (input.withDescriptions && post.description) {
      lines.push(`   ${post.description}`);
    }
  }

  lines.push("");
  lines.push(
    input.eventType === "PARTY"
      ? "Pre-party meeting 9:00 PM. Br. Risk speaks first."
      : "Pre-party meeting 2:45 PM. Br. Risk speaks first.",
  );

  if (input.riskCalls.length > 0) {
    lines.push("");
    lines.push("— RISK CALLS —");
    lines.push(...riskCallLines(input.riskCalls));
  }

  return lines.join("\n");
}

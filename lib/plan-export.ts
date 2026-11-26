import { format, parseISO } from "date-fns";

import { PLAN_SECTIONS } from "@/lib/seed-data/summer-items";

/*
 * The plan as text, for exec: Messenger-ready (spaced plain text, no markup,
 * like the roster export) and the source of the PDF. Pure and client-safe, so
 * the preview follows every edit.
 */

export type PlanExportInput = {
  termLabel: string;
  chair: string | null;
  sections: Record<string, string>;
  calendar: { slot: string; date: string | null; theme: string; themeFixed: boolean; floors: "ONE" | "TWO" }[];
  innovations: { title: string; kind: "SPECTACLE" | "SYSTEM" | null; owner: string | null; event: string | null }[];
  targets: { metric: string; target: string; baseline: string | null }[];
};

/** Light markdown down to what Messenger shows: no asterisks, bullets kept. */
function plain(text: string) {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)[*_](.+?)[*_](?=\s|$)/g, "$1$2")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .trim();
}

export function planSectionsAsText(input: PlanExportInput) {
  const blocks: { title: string; body: string }[] = [];
  for (const section of PLAN_SECTIONS) {
    let body = "";
    if (section.key === "calendar") {
      body = input.calendar
        .map((row) => {
          const when = row.date ? format(parseISO(row.date), "EEE d MMM") : "date to set";
          const theme = row.theme ? ` — ${row.theme}${row.themeFixed ? "" : " (rotating)"}` : "";
          return `${row.slot}: ${when}${theme}, ${row.floors === "ONE" ? "one floor" : "two floors"}`;
        })
        .join("\n");
    } else if (section.key === "innovations") {
      body = input.innovations
        .map((idea) => {
          const bits = [idea.kind === "SPECTACLE" ? "spectacle" : idea.kind === "SYSTEM" ? "system" : null, idea.owner, idea.event].filter(Boolean);
          return `• ${idea.title}${bits.length > 0 ? ` (${bits.join(", ")})` : ""}`;
        })
        .join("\n");
    } else if (section.key === "targets") {
      body = input.targets
        .filter((row) => row.target.trim() !== "")
        .map((row) => `${row.metric}: ${row.target}${row.baseline ? ` (last year ${row.baseline})` : ""}`)
        .join("\n");
    } else {
      body = plain(input.sections[section.key] ?? "");
    }
    if (body.trim()) blocks.push({ title: section.title, body });
  }
  return blocks;
}

export function planAsMessengerText(input: PlanExportInput) {
  const head = `SOCIAL PLAN — ${input.termLabel}${input.chair ? ` — Br. ${input.chair}` : ""}`;
  return [head, ...planSectionsAsText(input).map((block) => `\n— ${block.title.toUpperCase()} —\n${block.body}`)].join("\n");
}

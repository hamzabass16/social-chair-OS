import type { Fields } from "@/lib/sync-engine";
import { formatTimeOfDay, offsetLabel } from "@/lib/timeline";

/*
 * The text a chair pastes into the Manual for a change to an app-owned
 * standard. Pure, so `npm run check:manual` holds it to two rules against the
 * mirror:
 *
 * - **Only a line the Manual has is changed.** The app's own title for a step
 *   is not always the Manual's wording; when the Manual's section has no line
 *   with the old title, the instruction is to add the new one, not to change a
 *   line that is not there.
 * - **The Manual's style, not the app's task format.** No "- [ ]" checkbox, no
 *   "(SC)" owner, no list marker: those paste as literal symbols. Where the
 *   line goes and how (a checklist item, a bullet) is said in the instruction.
 *   Bold stays as `**…**`; Sync review copies it as bold.
 */

export const q = (text: unknown) => `“${String(text ?? "").trim()}”`;
export const clean = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim());

/**
 * One change as an instruction. `inManual` says whether the Manual's section
 * has a line with the old item's title; without one, a change is an addition
 * and a removal is nothing to do.
 */
function instruct(where: string, how: string, name: unknown, line: string | null, before: Fields | null, inManual: boolean) {
  const present = before !== null && inManual;
  if (line === null) return present ? `${where}, remove the line on ${q(name)}.` : `${where}: nothing to remove, the Manual has no line on ${q(name)}.`;
  if (!present) return `${where}, add ${how}:\n${line}`;
  return `${where}, replace the line on ${q(name)} with:\n${line}`;
}

const time = (value: unknown) => (clean(value) ? `${formatTimeOfDay(String(value))} ` : "");
const sentenceOf = (title: unknown, detail: unknown) => `${clean(title)}${clean(detail) ? `. ${clean(detail)}` : ""}`.replace(/\.\.$/, ".");
export const dayOf = (f: Fields) => `${offsetLabel(Number(f.dayOffset))}${f.appliesTo === "DARTY" ? " (darty)" : ""}`;
const afterParty = (f: Fields | null) => f !== null && Number(f.dayOffset) > 0;

export function runwaySentence(before: Fields | null, after: Fields | null, inManual: boolean) {
  const line = (f: Fields) => `${time(f.timeOfDay)}${sentenceOf(f.title, f.detail)}`;
  const whereOf = (f: Fields) => (afterParty(f) ? "Under Teardown" : `Under ${dayOf(f)}`);
  const howOf = (f: Fields) => (afterParty(f) ? "as a bullet" : "as a checklist item");
  const target = after ?? before!;
  // A task moved to another day: out of one place, into the other.
  if (before && after && whereOf(before) !== whereOf(after)) {
    const out = inManual ? `${whereOf(before)}, remove the line on ${q(before.title)}.\n` : "";
    return `${out}${whereOf(after)}, add ${howOf(after)}:\n${line(after)}`;
  }
  return instruct(whereOf(target), howOf(target), before?.title, after ? line(after) : null, before, inManual);
}

export function preDoorsSentence(before: Fields | null, after: Fields | null, inManual: boolean) {
  const line = after ? `${clean(after.time) ? `${clean(after.time)} ` : ""}${sentenceOf(after.title, after.detail)}` : null;
  return instruct("In the T−0 Event day Timeline", "as a checklist item", before?.title, line, before, inManual);
}

export function riskSentence(before: Fields | null, after: Fields | null, inManual: boolean) {
  const line = after ? `**${q(after.call)}** — ${clean(after.meaning)}. ${clean(after.action)}` : null;
  return instruct("Under Risk Management & Safety, with the other calls", "as a bullet", before?.call, line, before, inManual);
}

export function summerSentence(before: Fields | null, after: Fields | null, inManual: boolean) {
  const who = (f: Fields) => (f.for === "NEW" ? " (a first-year chair)" : f.for === "RETURNING" ? " (a returning chair)" : "");
  const line = after ? `**${clean(after.title)}**${clean(after.detail) ? `: ${clean(after.detail)}` : ""}${who(after)}` : null;
  return instruct("Under Phase 0", "as a bullet", before?.title, line, before, inManual);
}

export function handoverSentence(before: Fields | null, after: Fields | null, inManual: boolean) {
  const line = after ? `**${clean(after.group)}:** ${sentenceOf(after.title, after.why)}` : null;
  return instruct("Under Handing Over the Role", "as a paragraph", before?.title, line, before, inManual);
}

/** Whether pasted text carries the app's task format, which pastes as literal symbols. */
export const TASK_FORMAT = /^\s*[-*+]\s|\[ \]|\((SC|Br\.[^)]*|SC \+[^)]*)\)\s*$/m;

/**
 * A recorded change's text, split into what to do and what to paste: "Under
 * T−14, add as a checklist item:" and the line itself. Only the line is
 * copied; an instruction with nothing to paste (a removal) has none.
 */
export function splitPaste(text: string): { instruction: string; paste: string | null } {
  const at = text.lastIndexOf(":\n");
  if (at === -1) return { instruction: text, paste: null };
  return { instruction: text.slice(0, at + 1), paste: text.slice(at + 2) };
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Paste text for the clipboard: plain, and as HTML so `**…**` arrives in the Doc as bold, each line its own paragraph. */
export function richPaste(text: string) {
  const plain = text.replace(/\*\*(.+?)\*\*/g, "$1");
  const html = text
    .split("\n")
    .map((line) => `<p>${escapeHtml(line).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</p>`)
    .join("");
  return { plain, html };
}

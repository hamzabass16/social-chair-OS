import type { IdeaArea } from "@/lib/seed-data/idea-seed";
import { CHAPTER_NAME_ASCII, OPERATOR_ROLE } from "@/lib/chapter";

/*
 * The idea generator and the brainstorm export. Pure: no AI, no credentials,
 * no running cost — it works in ten years. `npm run check:ideas` covers it.
 */

export type DrawIdea = {
  key: string;
  title: string;
  description: string | null;
  kind: "SPECTACLE" | "SYSTEM" | null;
  areas: string[];
  status: string;
};

type Stress = { areas: IdeaArea[]; why: string };

export type StressInput = {
  type: "PARTY" | "DARTY";
  floors: "ONE" | "TWO";
  /** YYYY-MM-DD. */
  date: string;
  /** The night's guest forecast, and the house's usual night, when there is history. */
  expectedGuests?: number | null;
  typicalGuests?: number | null;
};

/** A night this much above the usual one is a big night. */
export const LARGE_NIGHT = 1.2;
const WINTER = [12, 1, 2, 3];
/** The term opens in September: its nights are the incoming year's first look. */
const OPENING = [9];

/**
 * The areas a night puts under strain, from what it is — its size, floors,
 * month and type — never its name, so a renamed or new party is read the
 * same way. Deliberately a short table a chair can read and argue with.
 */
export function stressFor(event: StressInput | null): Stress | null {
  if (!event) return null;
  const month = Number(event.date.slice(5, 7));
  const { expectedGuests: expected, typicalGuests: typical } = event;
  if (expected && typical && expected >= typical * LARGE_NIGHT) {
    return { areas: ["door", "safety"], why: `about ${expected} guests expected, well above the usual ${typical}: the door and capacity take the strain` };
  }
  if (WINTER.includes(month)) return { areas: ["coat check", "door"], why: "a winter night: every guest arrives in a coat" };
  if (event.type === "PARTY" && event.floors === "ONE") return { areas: ["production"], why: "a one-floor night: the room is the draw" };
  if (OPENING.includes(month)) return { areas: ["social media", "door"], why: "a first impression on the incoming year" };
  if (event.type === "DARTY") return { areas: ["darties", "production"], why: "a darty: the yard, the stage, and the entry" };
  return { areas: ["door", "coat check"], why: "a party: the door and coat check carry the night" };
}

/** A small seeded generator: the same seed draws the same pair, so a shuffle is just the next seed. */
function random(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function pick(ideas: DrawIdea[], stressed: string[], next: () => number) {
  if (ideas.length === 0) return null;
  // Three chances for an idea in a stressed area, one for the rest.
  const weights = ideas.map((idea) => (idea.areas.some((area) => stressed.includes(area)) ? 3 : 1));
  let roll = next() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ideas.length; i++) {
    roll -= weights[i];
    if (roll < 0) return ideas[i];
  }
  return ideas[ideas.length - 1];
}

/**
 * One spectacle and one system, drawn from the OPEN ideas, weighted toward the
 * areas the event stresses. `keep` holds one side while the other rerolls.
 */
export function drawPair(
  ideas: DrawIdea[],
  stress: Stress | null,
  seed: number,
  keep: { spectacle?: string; system?: string } = {},
) {
  const open = ideas.filter((idea) => idea.status === "OPEN");
  const stressed: string[] = stress?.areas ?? [];
  const next = random(seed);
  const side = (kind: "SPECTACLE" | "SYSTEM", kept?: string) =>
    (kept && open.find((idea) => idea.key === kept)) || pick(open.filter((idea) => idea.kind === kind), stressed, next);
  const spectacle = side("SPECTACLE", keep.spectacle);
  const system = side("SYSTEM", keep.system);

  const hit = [spectacle, system].flatMap((idea) => idea?.areas.filter((area) => stressed.includes(area)) ?? []);
  const why = stress
    ? hit.length > 0
      ? `Drawn toward ${[...new Set(hit)].join(" and ")}: ${stress.why}.`
      : `Nothing open in ${stress.areas.join(" or ")}, so drawn from the rest: ${stress.why}.`
    : "Drawn from every open idea: no event chosen.";
  return { spectacle, system, why };
}

/* ── The brainstorm export ────────────────────────────────────────────────── */

export type BrainstormInput = {
  termLabel: string;
  calendar: { slot: string; date: string | null; theme: string }[];
  figures: { basis: string; revenue: string | null; conversion: string | null; approval: string | null } | null;
  ideas: DrawIdea[];
  adopted: { title: string; kind: string | null }[];
  vision: string;
  notes: { role: string; section: string; text: string }[];
  event: { name: string; date: string; stress: Stress | null } | null;
  /** Every brother's name, so notes can be stripped of them. */
  names: string[];
};

/**
 * Names out of free text: every brother's full name and first name becomes
 * "a brother". The assistant needs what was said, never who said it.
 */
export function stripNames(text: string, names: string[]) {
  const words = new Set<string>();
  for (const name of names) {
    const clean = name.replace(/^Br\.\s*/, "").trim();
    if (clean) words.add(clean);
    const first = clean.split(/\s+/)[0];
    if (first && first.length > 2) words.add(first);
  }
  let out = text;
  for (const word of [...words].sort((a, b) => b.length - a.length)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\b(Br\\.\\s*)?${escaped}\\b`, "gi"), "a brother");
  }
  return out;
}

const RULE =
  "For every creative innovation that makes a party look better, build a smart automation that makes it run better. Spectacle without systems collapses under its own weight at 350 guests, and systems without spectacle is just a well-run night nobody remembers.";

/**
 * A self-contained prompt any assistant can read. No guest data of any kind,
 * no brother names: roles instead. When the board leans one way, it asks
 * mostly for the missing kind.
 */
export function brainstormPrompt(input: BrainstormInput) {
  const open = input.ideas.filter((idea) => idea.status === "OPEN" || idea.status === "PLANNED" || idea.status === "IN_PROGRESS");
  const spectacle = open.filter((idea) => idea.kind === "SPECTACLE").length;
  const system = open.filter((idea) => idea.kind === "SYSTEM").length;
  const total = spectacle + system;
  const lean =
    total >= 4 && Math.min(spectacle, system) / total < 0.25
      ? spectacle < system
        ? { missing: "spectacle", line: `The board is lopsided: ${spectacle} spectacle against ${system} system. Propose mostly spectacle — ideas that make a party look and feel better — with at most one system idea.` }
        : { missing: "system", line: `The board is lopsided: ${system} system against ${spectacle} spectacle. Propose mostly system — automations that make a party run better — with at most one spectacle idea.` }
      : null;

  const lines: string[] = [];
  lines.push(
    `You are helping the incoming ${OPERATOR_ROLE} of a university fraternity house, ${CHAPTER_NAME_ASCII}, plan next year's parties.`,
    "The Social Chair runs the house's parties end to end: themes, the door and ticketing, the bar, coat check, production, safety, and the brothers who staff each post.",
    `Your task: propose party innovations for ${input.termLabel}, each either a spectacle or a system, grounded in the context below. Build on the open ideas; do not repeat them.`,
    "",
    "## The rule",
    `From the house's own advice to every Social Chair: "${RULE}"`,
  );
  if (lean) lines.push("", lean.line);

  lines.push(
    "",
    "## The house",
    "- A house party holds about 500 people. Parties run on two floors by default; darties are daytime, outdoor, in the yard.",
    "- The door runs a guest list and a walk-in line; guests pay by e-transfer or at the door; there is a coat check, two bars, and a basement.",
    "- Rush happens in the fall. The summer darties, built around rush, open the year; the first parties are the incoming class's first impression.",
    "",
    "The calendar for the year:",
    ...input.calendar.map((slot) => `- ${slot.slot}${slot.date ? ` (${slot.date})` : ""}${slot.theme ? ` — ${slot.theme}` : ""}`),
  );

  lines.push("", "## What the numbers say");
  if (input.figures) {
    lines.push(
      `Last term, over ${input.figures.basis}:`,
      ...(input.figures.revenue ? [`- Approved revenue per party: ${input.figures.revenue}`] : []),
      ...(input.figures.approval ? [`- Approval rate, submitted to approved: ${input.figures.approval}`] : []),
      ...(input.figures.conversion ? [`- Conversion, submitted to paid: ${input.figures.conversion}`] : []),
    );
  }
  lines.push(
    "- From the house's own analysis: approved revenue stays flat whatever the number of invites. The constraint is not demand, it is approval and conversion — guests who submit and never pay.",
  );

  lines.push("", "## Open ideas already on the board");
  lines.push(
    ...open.map(
      (idea) =>
        `- ${idea.title} (${idea.kind === "SPECTACLE" ? "spectacle" : idea.kind === "SYSTEM" ? "system" : "untagged"}${idea.areas.length > 0 ? `; ${idea.areas.join(", ")}` : ""})${idea.description ? `: ${idea.description}` : ""}`,
    ),
  );

  lines.push("", "## This year's plan so far");
  lines.push(input.adopted.length > 0 ? "Adopted:" : "Nothing adopted yet.");
  lines.push(...input.adopted.map((idea) => `- ${idea.title}${idea.kind ? ` (${idea.kind.toLowerCase()})` : ""}`));
  if (input.vision.trim()) lines.push("", "The vision exec gave:", stripNames(input.vision.trim(), input.names));

  if (input.notes.length > 0) {
    lines.push("", "## From this summer's meetings");
    for (const note of input.notes) lines.push(`- ${note.role} (${note.section}): ${stripNames(note.text.replace(/\s+/g, " ").trim(), input.names)}`);
  }

  if (input.event) {
    lines.push("", "## The event to focus on", `${input.event.name}, ${input.event.date}.`);
    if (input.event.stress) lines.push(`It stresses ${input.event.stress.areas.join(" and ")}: ${input.event.stress.why}.`);
  }

  lines.push(
    "",
    "## How to answer",
    "Propose 8 to 12 ideas, one per line, in exactly this format and nothing else:",
    "Title | description | spectacle or system | area",
    "The area is one of: door, coat check, pricing, ticketing, production, safety, social media, house, operations, feedback, darties.",
    "Keep each description to one or two sentences a chair could act on.",
  );
  return { text: lines.join("\n"), lean: lean?.missing ?? null };
}

/* ── Pasting ideas back ───────────────────────────────────────────────────── */

export type Draft = { title: string; description: string; kind: "SPECTACLE" | "SYSTEM"; areas: IdeaArea[] };

const AREAS: IdeaArea[] = ["door", "coat check", "pricing", "ticketing", "production", "safety", "social media", "house", "operations", "feedback", "darties"];

/**
 * Lines in the requested format become drafts; every other non-blank line is
 * returned as it is, for the chair to enter by hand — never dropped silently.
 */
export function parsePastedIdeas(text: string) {
  const drafts: Draft[] = [];
  const unmatched: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
    if (!line) continue;
    const parts = line.split("|").map((part) => part.trim().replace(/^\*\*|\*\*$/g, ""));
    const kind = parts[2]?.toLowerCase();
    const area = parts[3]?.toLowerCase() as IdeaArea | undefined;
    if (parts.length >= 4 && parts[0] && (kind === "spectacle" || kind === "system")) {
      drafts.push({
        title: parts[0].slice(0, 120),
        description: parts[1] ?? "",
        kind: kind === "spectacle" ? "SPECTACLE" : "SYSTEM",
        areas: area && AREAS.includes(area) ? [area] : [],
      });
    } else if (!/^title\s*\|/i.test(line)) {
      unmatched.push(line);
    }
  }
  return { drafts, unmatched };
}

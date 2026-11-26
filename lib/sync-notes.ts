/*
 * Every piece of text a chair keeps in the Drive documents, as Sync review
 * shows it: the one source. The note under each synced section's heading, in
 * its document. Pure, so `npm run check:manual` pastes each one right beside the
 * values it describes and proves the document still parses the same: a note
 * must never quote a value a parser could read.
 */
export const SYNC_NOTES: Record<"job-posts" | "calendar" | "beverage" | "tariff", string> = {
  "job-posts":
    "Kept in sync with the app. Keep these column headers — Area, Post, # of Brothers on Job, Description (no Area for darties) — and one row per post.",
  "calendar":
    "Kept in sync with the app. Keep these column headers — When, Event, Theme Status, Scale & Purpose — and the event's name in bold.",
  "beverage":
    "Kept in sync with the app. Keep the City Liquor table's column headers — Product, Size, ABV, Price — and word the Spirits Direct sentences as they are now: the price per bottle, the bottle deposit, the sales tax, the one-bottle shipped price and the shipping protection.",
  "tariff":
    "Kept in sync with the app. Keep one line per tier, as now: the tier, a colon, then its price in CAD.",
};

/**
 * The note under each heading the app holds the working copy of. The section
 * hash ignores a line that starts this way, so pasting one is never a change.
 */
export const OWNED_NOTES: { heading: string; note: string }[] = [
  { heading: "Planned Event Timeline", note: "The app holds the working version of this timeline (Settings → Standards → Runway). Changes are recorded here and in the Change Log." },
  {
    heading: "T−0 · FRIDAY — Event day Timeline",
    note: "The app holds the working version of this timeline and the pre-doors checks (Settings → Standards → Runway and Event-day checks). Changes are recorded here and in the Change Log.",
  },
  { heading: "Risk Management & Safety", note: "The app holds the working version of the risk calls (Settings → Standards → Risk calls). Changes are recorded here and in the Change Log." },
  { heading: "Job Structure & Roster", note: "The app holds the working version of the shift times (Settings → Standards → Shift times). Changes are recorded here and in the Change Log." },
  { heading: "Phase 0: Pre-Rush Season Planning", note: "The app holds the working version of these steps (Settings → Standards → Summer steps). Changes are recorded here and in the Change Log." },
  { heading: "Handing Over the Role", note: "The app holds the working version of these steps (Settings → Standards → Handover steps). Changes are recorded here and in the Change Log." },
];

/** How the app and the documents stay in step, in the Manual's words. */
const MODEL_SENTENCE =
  "**This Manual is the rules. The app is where you carry them out.** The Manual and the Beverage doc are written here in Drive. The standards the app uses from them, like job posts, prices and the timeline, can be changed in either place: the app shows every difference in **Settings → Sync review**, and every change is justified in the **Change Log** at the end of this Manual. Equipment, decorations, stock, rosters, tasks, guest decisions and results live only in the app. Never copy figures from the app into this Manual; link to them.";

/** The two sentences in the Manual that state how the app and the documents stay in step. Restore them if an edit loses them. */
export const MODEL_SENTENCES: { where: string; text: string }[] = [
  {
    where: "The Manual, under the heading SOCIAL OS, the paragraph after the one linking the app",
    text: MODEL_SENTENCE,
  },
  {
    where: "The Manual, under the heading Job Structure & Roster, the paragraph just above For Parties",
    text: "**The posts and descriptions below are kept in sync with the app.** Change a post here or in the app under Settings → Standards, and record why in the Change Log.",
  },
];

/**
 * The Change Log, as the Manual needs it: a Heading 1 at the very end. At a
 * lower level it would sit inside Handing Over the Role, and every line logged
 * would read as a change to that section.
 */
export const CHANGE_LOG_SETUP = "Change Log\n\n| Date | Chair | What changed | Why | Code |\n| :-- | :-- | :-- | :-- | :-- |";

/**
 * Edits the Manual owes to a change in how the app works, in sections the app
 * does not hold the working copy of: no Change Log line, only the text. Each
 * shows in Sync review while `find` is still in the synced Manual (compared
 * without formatting), so it goes away on its own once pasted. An edit to an
 * app-owned section goes through the Change Log instead, from Settings →
 * Standards or `npm run sync:change-log`.
 */
export const MANUAL_EDITS: {
  key: string;
  where: string;
  find: string;
  /** In the Manual's own style: bold as `**…**`, never a list marker. Null for a line to delete. */
  text: string | null;
}[] = [
  {
    key: "equipment-in-the-app-model",
    where: "The Manual, under the heading SOCIAL OS: replace the paragraph that begins “This Manual is the rules” with",
    find: "The Manual, the Beverage doc and the equipment docs are written here in Drive.",
    text: MODEL_SENTENCE,
  },
  {
    key: "equipment-in-the-app-setup",
    where: "The Manual → Setup & Production: replace the two equipment bullets, both preview tables under them, and the line “The app reads both equipment docs…” with two bullets",
    find: "The app reads both equipment docs to build each event's pull list and shows what must be rented.",
    text: [
      "**Equipment and decorations** are kept in the app's **Equipment** page: every item the house owns, with its party theme, quantity, location in the house and condition, and a history of every change, who made it and when. It also holds the rental shop quantities for a one-floor and a two-floor party. Each event's pull list is built from both and shows what must be rented.",
      "**The offline copy:** after every party, export the equipment and stock report from the app (**Equipment** or **Stock** → **Export report**) and upload it to the **Equipment & Stock Reports** folder in this Drive folder. The app cannot write to Drive, so the chair uploads it. If the app is ever down, the newest report there is the list.",
    ].join("\n"),
  },
  {
    // The runway's T+1 task gives its new wording through the Change Log, as an
    // addition: the Manual never had the app's title for it, so its old line stays until deleted.
    key: "equipment-in-the-app-teardown",
    where: "The Manual → Phase 3 → Teardown: delete the line “Update the equipment docs for anything broken, lost or used up.” The Change Log's T+1 change adds the line that replaces it",
    find: "Update the equipment docs for anything broken, lost or used up.",
    text: null,
  },
];

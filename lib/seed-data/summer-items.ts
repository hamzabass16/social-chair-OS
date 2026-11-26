/**
 * The summer checklist: what a Social Chair does between the last party of one
 * year and the first of the next. From the Manual's Phase 0 (Pre-Rush Season
 * Planning). Keys are stable — progress rows point at them.
 *
 * New or returning is derived, never asked: a chair who held the previous
 * term too is returning.
 */

/** The plan's sections, in order. Meeting notes attach to one. */
export const PLAN_SECTIONS = [
  { key: "vision", title: "Vision", prompt: "How exec wants next year's parties to look." },
  { key: "calendar", title: "Calendar", prompt: "Every slot, with its date, theme and floors." },
  { key: "rush", title: "Rush", prompt: "The darties, the bulk spirit order, rush-specific innovations." },
  { key: "innovations", title: "Innovations", prompt: "The ideas adopted from the board." },
  { key: "marketing", title: "Marketing", prompt: "Social media strategy and the poster style for the year." },
  { key: "risk", title: "Risk", prompt: "Changes agreed with Br. Risk: strategies, the three calls, the drills." },
  { key: "pricing", title: "Pricing and ticketing", prompt: "Tiers, the ticketing system, group discounts." },
  { key: "targets", title: "Targets", prompt: "Last term's baseline beside each target you set." },
  { key: "manual", title: "Manual changes", prompt: "What you will update in the Doc this year." },
  { key: "questions", title: "Open questions for exec", prompt: "What you need exec to decide." },
] as const;

export type PlanSectionKey = (typeof PLAN_SECTIONS)[number]["key"];

export type SummerLink =
  | { kind: "app"; href: string; label: string }
  | { kind: "manual-doc"; label: string }
  | { kind: "previous-term"; to: "analytics" | "plan"; label: string };

export type SummerItem = {
  key: string;
  title: string;
  detail?: string;
  /** NEW: first-year chairs only, at the top. RETURNING: in their place. */
  for: "ALL" | "NEW" | "RETURNING";
  /**
   * A meeting captures notes, attributed to the brother met. They appear under
   * this plan section; \`role\` is how the brainstorm export names who was met,
   * since it never carries a name.
   */
  meeting?: { section: PlanSectionKey; role: string };
  link?: SummerLink;
};

export const SUMMER_ITEMS: SummerItem[] = [
  // New chair only
  {
    key: "read-manual",
    for: "NEW",
    title: "Read the Manual in full",
    link: { kind: "app", href: "/reference/manual", label: "Open the Manual" },
  },
  {
    key: "complete-handover",
    for: "NEW",
    title: "Complete the handover with the previous chair",
    link: { kind: "app", href: "/more/handover", label: "Open the handover checklist" },
  },

  // Returning chair only
  {
    key: "review-last-plan",
    for: "RETURNING",
    title: "Review your plan from last summer against what happened",
    detail: "The most useful thing a second-year chair can do, and nobody does it without a prompt.",
    link: { kind: "previous-term", to: "plan", label: "Open last year's plan" },
  },
  {
    key: "manual-changes",
    for: "RETURNING",
    title: "Review what changed in the Manual",
    detail: "The diff since last summer arrives with version history. Until then, the Doc.",
    link: { kind: "manual-doc", label: "Open the Manual in Drive" },
  },

  // Every chair
  {
    key: "review-results",
    for: "ALL",
    title: "Review last year's results in Analytics",
    link: { kind: "previous-term", to: "analytics", label: "Open last year's Analytics" },
  },
  {
    key: "meet-exec",
    for: "ALL",
    title: "Meet exec",
    detail: "How they want next year's parties to look, and what should change.",
    meeting: { section: "vision", role: "Exec" },
  },
  {
    key: "meet-risk",
    for: "ALL",
    title: "Meet Br. Risk",
    detail: "New risk strategies, and any changes to the three calls or the drills.",
    meeting: { section: "risk", role: "Br. Risk" },
  },
  {
    key: "meet-merch",
    for: "ALL",
    title: "Meet Br. Marketing",
    detail: "The poster style for the year.",
    meeting: { section: "marketing", role: "Br. Marketing" },
  },
  {
    key: "meet-previous",
    for: "ALL",
    title: "Meet the previous Marketing, Rush and Social Chairs",
    detail: "Review last year's events account: what worked, what did not, and who the audience is now.",
    meeting: { section: "marketing", role: "The previous Marketing, Rush and Social Chairs" },
  },
  {
    key: "meet-rush",
    for: "ALL",
    title: "Meet the current Rush Chair",
    detail: "Brainstorm new ideas for rush events.",
    meeting: { section: "rush", role: "The Rush Chair" },
  },
  {
    key: "review-ideas",
    for: "ALL",
    title: "Review the ideas board and adopt what you will attempt",
    link: { kind: "app", href: "/summer/ideas", label: "Open the ideas board" },
  },
  {
    key: "set-calendar",
    for: "ALL",
    title: "Set the calendar",
    detail: "Themes for the rotating slots, dates for every slot, and the 2 to 3 summer darties.",
    link: { kind: "app", href: "/summer/plan#calendar", label: "Open the calendar" },
  },
  {
    key: "order-grain",
    for: "ALL",
    title: "Order the bulk spirit case for rush",
    detail: "A 12-bottle case covers two events and takes about two weeks.",
    link: { kind: "app", href: "/beverage#bulk", label: "Check stock and the case" },
  },
  // Yearly upkeep: what keeps the app true without a developer.
  {
    key: "verify-beverage",
    for: "ALL",
    title: "Re-verify the beverage prices in Drive",
    detail: "The City Liquor table and the Spirits Direct quote in the Beverage doc. The calculator reads them on the next sync; the Reference page lists any figure the doc no longer agrees with.",
    link: { kind: "app", href: "/reference/beverage", label: "Open the Beverage doc" },
  },
  {
    key: "update-greens",
    for: "ALL",
    title: "Update The Greens in Drive, then approve the new names",
    detail: "New names wait in Settings → The Greens. Nothing is drawn until approved.",
    link: { kind: "app", href: "/more/greens", label: "Open The Greens" },
  },
  {
    key: "update-equipment",
    for: "ALL",
    title: "Update the equipment in the app",
    detail: "What is in the house, where, and in what condition, and the rental shop quantities for one and two floors. The pull list reads them.",
    link: { kind: "app", href: "/equipment", label: "Open Equipment" },
  },
  {
    key: "update-dependencies",
    for: "ALL",
    title: "Update the dependencies and Node with Claude Code",
    detail: "Open the repository in Claude Code and ask it to update the dependencies and the Node version, run npm run verify, and deploy. A year of skipped updates is a week of work; one a year is an hour.",
  },
  {
    key: "draft-plan",
    for: "ALL",
    title: "Draft the plan and share it with exec",
    link: { kind: "app", href: "/summer/plan", label: "Open the plan" },
  },
  {
    key: "update-manual",
    for: "ALL",
    title: "Update the Manual",
    detail: "It must be updated every year.",
    link: { kind: "manual-doc", label: "Open the Manual in Drive" },
  },
];

/** The items for a chair, in order: their variant first, then every chair's. */
export function summerItemsFor(returning: boolean) {
  const variant = returning ? "RETURNING" : "NEW";
  return SUMMER_ITEMS.filter((item) => item.for === variant || item.for === "ALL");
}

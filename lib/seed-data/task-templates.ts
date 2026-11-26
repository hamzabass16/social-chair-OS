/**
 * The event runways, seeded from the Manual.
 *
 * PARTY is transcribed from the example Manual's "Planned Event Timeline" and
 * its T−0 run sheet; DARTY is the same runway compressed for a daytime yard
 * event. A chapter replaces both with its own through Settings → Standards.
 *
 * `timeOfDay` is local house time, 24h. **Hours before 06:00 belong to the
 * following calendar day** — a party's 12:45 AM last call is the same working
 * night as its 10:00 PM doors, so it stays at dayOffset 0.
 */

/**
 * Where a task's work happens. The timeline renders it as a link to that
 * screen, pre-scoped to the task's own event.
 */
export const TASK_LINKS = ["beverage-bulk", "beverage-plan", "stock-count", "equipment"] as const;
export type TaskLink = (typeof TASK_LINKS)[number];


export type TaskSeed = {
  dayOffset: number;
  timeOfDay?: string;
  title: string;
  detail?: string;
  defaultOwnerRole?: string;
  isHardDeadline?: boolean;
  /** Publishing something: ticking it offers to log the post. */
  isPost?: boolean;
  link?: TaskLink;
};

const RECORD_LEFTOVERS: TaskSeed = {
  dayOffset: 1,
  title: "Record leftover stock",
  detail:
    "Every item. Opened spirits by the mL left, unopened mixers as full bottles. Leftover mixed punch is poured out, never counted.",
  defaultOwnerRole: "SC",
  link: "stock-count",
};

const CHECK_EQUIPMENT: TaskSeed = {
  dayOffset: -9,
  title: "Check equipment against the pull list; reserve any rentals",
  detail: "Reserve early: sound and lighting rentals go fast on party weekends.",
  defaultOwnerRole: "SC",
  link: "equipment",
};

/** Equipment is kept in the app; the report uploaded to the reports folder is the Manual's offline copy. */
const UPDATE_EQUIPMENT: TaskSeed = {
  dayOffset: 1,
  title: "Update equipment in the app: anything broken, lost, or used up",
  detail: "Then export the equipment and stock report and upload it to the Equipment & Stock Reports folder in Drive: the app cannot upload it for you.",
  defaultOwnerRole: "SC",
  link: "equipment",
};

const PLAN_BEVERAGES: TaskSeed = {
  dayOffset: -2,
  timeOfDay: "17:00",
  title: "Plan beverages in the calculator",
  detail: "Stock on hand, what the event needs, and only the shortfall to buy: the exact bottles and the store notes.",
  isHardDeadline: true,
  defaultOwnerRole: "SC",
  link: "beverage-plan",
};

export const PARTY_TASKS: TaskSeed[] = [
  // T−14 · Confirm and order
  {
    dayOffset: -14,
    title: "Confirm date and theme with exec",
    detail: "Even if it is already in the calendar: check what else is on campus that night.",
    defaultOwnerRole: "SC",
  },
  {
    dayOffset: -14,
    title: "Check spirit stock for the next two events; order the bulk case if short",
    detail: "The bulk order takes about two weeks, so this is the last point it is still an option.",
    defaultOwnerRole: "SC",
    link: "beverage-bulk",
  },
  { dayOffset: -14, title: "Book the DJ", defaultOwnerRole: "SC" },

  // T−11 · Chapter meeting
  { dayOffset: -11, title: "Announce the date and theme at the chapter meeting", defaultOwnerRole: "SC" },

  // T−9 · Lock the concept
  { dayOffset: -9, title: "Poster brief sent", defaultOwnerRole: "SC + Br. Marketing" },
  CHECK_EQUIPMENT,
  { dayOffset: -9, title: "Coat check wristbands counted", detail: "Reorder if fewer than the expected guests.", defaultOwnerRole: "SC" },

  // T−8 · Assets
  { dayOffset: -8, title: "Poster reviewed and approved", defaultOwnerRole: "SC + Br. Marketing" },
  { dayOffset: -8, title: "Decorations ordered", detail: "Check the decoration stock in the app's Equipment page first.", defaultOwnerRole: "SC" },

  // T−7 · Marketing live
  {
    dayOffset: -7,
    title: "Poster published, ticket link live",
    isPost: true,
    detail: "Test the ticket link yourself before anything goes out.",
    defaultOwnerRole: "Br. Marketing",
  },
  { dayOffset: -7, title: "Email past guests", defaultOwnerRole: "SC" },
  { dayOffset: -7, title: "Invites Leaderboard posted to the chapter chat", defaultOwnerRole: "SC" },

  // T−6, T−5 · Push. Daily activities, so they appear on both days.
  { dayOffset: -6, title: "Promotional content posted", isPost: true, defaultOwnerRole: "Br. Marketing" },
  { dayOffset: -6, title: "Ticket sales reconciled", defaultOwnerRole: "SC" },
  { dayOffset: -5, title: "Promotional content posted", isPost: true, defaultOwnerRole: "Br. Marketing" },
  { dayOffset: -5, title: "Ticket sales reconciled", defaultOwnerRole: "SC" },

  // T−4 · Chapter meeting
  { dayOffset: -4, title: "Remind brothers and read out the leaderboard", defaultOwnerRole: "SC" },
  { dayOffset: -4, title: "Kegs ordered and delivery booked", defaultOwnerRole: "SC" },

  // T−3 · Sales checkpoint
  {
    dayOffset: -3,
    title: "Sales checkpoint against the same event last year",
    detail: "If behind: adjust pricing, extend promotion, or push brother invites. Send each brother his Unpaid list.",
    defaultOwnerRole: "SC + Br. Treasurer",
  },

  // T−2 · 5:00 PM hard deadline
  { dayOffset: -2, timeOfDay: "17:00", title: "DJ confirmed", isHardDeadline: true, defaultOwnerRole: "SC" },
  { dayOffset: -2, timeOfDay: "17:00", title: "Kegs confirmed", isHardDeadline: true, defaultOwnerRole: "SC" },
  PLAN_BEVERAGES,
  { dayOffset: -2, timeOfDay: "17:00", title: "Spirit on hand for the full batch count", isHardDeadline: true, defaultOwnerRole: "SC" },
  { dayOffset: -2, timeOfDay: "17:00", title: "Water bought for both bars", isHardDeadline: true, defaultOwnerRole: "SC" },
  {
    dayOffset: -2,
    timeOfDay: "17:00",
    title: "Banned list loaded into check-in",
    detail: "Before the guest list goes live.",
    isHardDeadline: true,
    defaultOwnerRole: "SC",
  },
  { dayOffset: -2, timeOfDay: "17:00", title: "Rentals confirmed", isHardDeadline: true, defaultOwnerRole: "SC", link: "equipment" },
  { dayOffset: -2, timeOfDay: "17:00", title: "Decorations arrived", isHardDeadline: true, defaultOwnerRole: "SC" },

  // T−1 · Build day
  {
    dayOffset: -1,
    title: "Setup checklist finalised",
    detail: "A brother's name against every line.",
    defaultOwnerRole: "SC + Br. House",
  },
  { dayOffset: -1, title: "Coat check supplies ready", detail: "Wristbands, markers, hangers.", defaultOwnerRole: "SC" },
  { dayOffset: -1, title: "Lighting and sound tested", defaultOwnerRole: "SC" },
  { dayOffset: -1, title: "Transport arranged for pickups and returns", defaultOwnerRole: "SC" },

  // T−0 · Event day run sheet
  { dayOffset: 0, timeOfDay: "11:00", title: "Final update sent to the chapter chat", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "12:00", title: "Rentals and mixers collected", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "14:00", title: "Kegs delivered and kept cold", defaultOwnerRole: "Br. House" },
  { dayOffset: 0, timeOfDay: "17:00", title: "Ice bought", defaultOwnerRole: "SC" },
  {
    dayOffset: 0,
    timeOfDay: "18:00",
    title: "Guest list and AP password finalised and sent",
    detail: "Draw the password from The Greens with the picker on the app's T−0 page.",
    isHardDeadline: true,
    defaultOwnerRole: "SC",
  },
  {
    dayOffset: 0,
    timeOfDay: "18:30",
    title: "AP list closed",
    detail: "No additions after this point.",
    isHardDeadline: true,
    defaultOwnerRole: "SC",
  },
  { dayOffset: 0, timeOfDay: "19:00", title: "Setup begins per the checklist", detail: "Sound first, then lighting, then decorations.", defaultOwnerRole: "SC + Br. House" },
  { dayOffset: 0, timeOfDay: "19:30", title: "Card reader and cash float tested", defaultOwnerRole: "SC + Br. Treasurer" },
  { dayOffset: 0, timeOfDay: "19:30", title: "Keg taps tested", defaultOwnerRole: "Br. House" },
  { dayOffset: 0, timeOfDay: "20:00", title: "Coat check and door supplies at their stations", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "20:00", title: "Line barriers set", detail: "Ticket line and walk-in line kept apart.", defaultOwnerRole: "Door brothers" },
  { dayOffset: 0, timeOfDay: "20:15", title: "Private rooms locked", defaultOwnerRole: "Br. House" },
  {
    dayOffset: 0,
    timeOfDay: "20:30",
    title: "Egress check",
    detail: "Walk every floor. Every occupied area has a clear exit, and every lock on an exit route opens from inside without a key.",
    defaultOwnerRole: "SC + Br. Risk",
  },
  {
    dayOffset: 0,
    timeOfDay: "21:00",
    title: "Pre-party meeting",
    detail: "Br. Risk speaks first. Then posts, shift times and the floor plans.",
    defaultOwnerRole: "SC + Br. Risk",
  },
  { dayOffset: 0, timeOfDay: "21:30", title: "Drills: police at the door, a fight, an evacuation", defaultOwnerRole: "Br. Risk" },
  { dayOffset: 0, timeOfDay: "21:45", title: "Photograph the full setup", defaultOwnerRole: "Photographer" },
  { dayOffset: 0, timeOfDay: "21:50", title: "All posts manned, first batches mixed", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "22:00", title: "Doors open", defaultOwnerRole: "Door brothers" },
  { dayOffset: 0, timeOfDay: "23:30", title: "Shift change", detail: "The first shift briefs the second at each post.", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "00:45", title: "Last call, coat check goes to four brothers", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "01:00", title: "Music down, house cleared", defaultOwnerRole: "Security" },

  // T+1 · Teardown
  { dayOffset: 1, title: "Rentals returned", defaultOwnerRole: "SC" },
  RECORD_LEFTOVERS,
  UPDATE_EQUIPMENT,
];

/** The party runway compressed for a daytime yard event: three posts, no coat check, no basement. */
export const DARTY_TASKS: TaskSeed[] = [
  // T−7 · Lock the concept
  { dayOffset: -7, title: "Theme, date and capacity target confirmed", defaultOwnerRole: "SC" },
  { dayOffset: -7, title: "DJ booked", defaultOwnerRole: "SC" },
  { dayOffset: -7, title: "Poster brief sent", defaultOwnerRole: "SC + Br. Marketing" },
  { dayOffset: -7, title: "Spirit and mixer stock counted against expected attendance", defaultOwnerRole: "SC" },
  { ...CHECK_EQUIPMENT, dayOffset: -7, detail: undefined },

  // T−5 · Marketing live
  { dayOffset: -5, title: "Poster published, ticket link live", isPost: true, defaultOwnerRole: "Br. Marketing" },
  { dayOffset: -5, title: "Email past guests", defaultOwnerRole: "SC" },

  // T−3 · Sales checkpoint
  {
    dayOffset: -3,
    title: "Sales checkpoint against the last comparable darty",
    detail: "If behind: adjust pricing, extend promotion, push brother invites.",
    defaultOwnerRole: "SC + Br. Treasurer",
  },

  // T−2 · 5:00 PM hard deadline
  { dayOffset: -2, timeOfDay: "17:00", title: "DJ confirmed", isHardDeadline: true, defaultOwnerRole: "SC" },
  PLAN_BEVERAGES,
  { dayOffset: -2, timeOfDay: "17:00", title: "Kegs and spirits secured", isHardDeadline: true, defaultOwnerRole: "SC" },
  { dayOffset: -2, timeOfDay: "17:00", title: "Rentals confirmed", isHardDeadline: true, defaultOwnerRole: "SC", link: "equipment" },
  {
    dayOffset: -2,
    timeOfDay: "17:00",
    title: "Banned list loaded before the guest list goes live",
    isHardDeadline: true,
    defaultOwnerRole: "SC",
  },

  // T−1 · Prep
  { dayOffset: -1, title: "Yard cleared and stage position marked", detail: "Against the darty floor plan.", defaultOwnerRole: "SC + Br. House" },

  // T−0 · Event day
  { dayOffset: 0, timeOfDay: "11:00", title: "Mixers and ice bought", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "12:00", title: "Rentals collected", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "13:00", title: "Setup begins", detail: "Stage and DJ first, then the bar.", defaultOwnerRole: "SC + Br. House" },
  { dayOffset: 0, timeOfDay: "14:15", title: "Egress check, yard exits clear", defaultOwnerRole: "SC + Br. Risk" },
  { dayOffset: 0, timeOfDay: "14:30", title: "First batches mixed", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "14:45", title: "Pre-party meeting", detail: "Br. Risk speaks first.", defaultOwnerRole: "SC + Br. Risk" },
  { dayOffset: 0, timeOfDay: "15:00", title: "Doors", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "16:30", title: "Shift change", defaultOwnerRole: "SC" },
  { dayOffset: 0, timeOfDay: "18:00", title: "Close", defaultOwnerRole: "SC" },

  // T+1 · Teardown
  RECORD_LEFTOVERS,
  UPDATE_EQUIPMENT,
];

/**
 * Titles a reseed renames on events that have not happened yet, old to new —
 * so a reworded task carries its done state and owner across instead of
 * appearing twice.
 */
export const RENAMED_TASKS: Record<string, string> = {};

/** Template rows for both runways — what `db:seed` and `db:reseed-tasks` insert. */
export function taskTemplateRows() {
  const rows = (appliesTo: "PARTY" | "DARTY", list: TaskSeed[]) =>
    list.map((task, index) => ({
      appliesTo,
      dayOffset: task.dayOffset,
      timeOfDay: task.timeOfDay ?? null,
      title: task.title,
      detail: task.detail ?? null,
      defaultOwnerRole: task.defaultOwnerRole ?? null,
      isHardDeadline: task.isHardDeadline ?? false,
      isProvisional: false,
      link: task.link ?? null,
      isPost: task.isPost ?? false,
      sortOrder: index,
    }));
  return [...rows("PARTY", PARTY_TASKS), ...rows("DARTY", DARTY_TASKS)];
}

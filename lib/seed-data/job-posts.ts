/**
 * Standing job posts, from the Parties and Darties Job List docs. Descriptions
 * are the operative rules for each post; the Manual carries the same text under
 * "Job Structure & Roster".
 *
 * As shipped, these are the example Manual's posts. A chapter replaces them
 * with its own in the Manual, and Settings → Sync review brings them in.
 */

export type JobPostSeed = {
  area: string;
  name: string;
  /** The minimum; 0 when the Manual's condition lets the post go unfilled. */
  brothersRequired: number;
  /** The maximum, when the Manual gives a range; the minimum otherwise. */
  brothersMax?: number;
  /** The Manual's condition, as written. */
  brothersNote?: string;
  description: string;
  appliesTo: "PARTY" | "DARTY" | "BOTH";
};

export const PARTY_JOB_POSTS: JobPostSeed[] = [
  {
    area: "Door",
    name: "Front door",
    brothersRequired: 1,
    description:
      "Let guests in a few at a time, only when the ticket check is ready for them. Keep the entrance clear and tell the line when the house is full.",
    appliesTo: "PARTY",
  },
  {
    area: "Door",
    name: "Ticket check",
    brothersRequired: 2,
    description:
      "Scan every ticket and let nobody through unverified. Check student ID. Charge walk-ins the posted door price. Stay calm and polite, and call security rather than argue.",
    appliesTo: "PARTY",
  },
  {
    area: "Door",
    name: "Line control",
    brothersRequired: 1,
    description:
      "Keep the ticket line and the walk-in line apart and moving. Tell the people waiting what to have ready: ticket, ID, and bags for coat check.",
    appliesTo: "PARTY",
  },
  {
    area: "Inside",
    name: "Coat check",
    brothersRequired: 2,
    brothersMax: 2,
    brothersNote: "4 at close",
    description:
      "One numbered wristband per guest, the matching number on every item they hand in, numbers in arrival order. Hang items in blocks of ten. At close, one brother takes numbers at the counter and another fetches them, five at a time. A missing item: take a name and number, keep the line moving.",
    appliesTo: "PARTY",
  },
  {
    area: "Inside",
    name: "Hallway guard",
    brothersRequired: 1,
    description:
      "Keep guests out of the private floors and rooms. Watch the hallway and call security early. Never leave the post unattended.",
    appliesTo: "PARTY",
  },
  {
    area: "Bar",
    name: "Main bar",
    brothersRequired: 2,
    description:
      "Serve punch and beer in half cups only. Watch every cup for spiking, refuse anyone who has had enough and offer water instead, and keep water stocked. Call the punch maker before the cooler runs dry. Stay sober enough to judge.",
    appliesTo: "PARTY",
  },
  {
    area: "Bar",
    name: "Basement bar",
    brothersRequired: 2,
    description:
      "As the main bar, for the basement. Half cups only, water always out, and call the punch maker before the cooler runs dry.",
    appliesTo: "PARTY",
  },
  {
    area: "Security",
    name: "Floor security",
    brothersRequired: 2,
    description:
      "Walk the main floor, watch for trouble and step in early. Keep your phone on. On the second shift, help clear the house at close.",
    appliesTo: "PARTY",
  },
  {
    area: "Security",
    name: "DJ guard",
    brothersRequired: 1,
    brothersMax: 2,
    description:
      "Keep everyone off the DJ booth and away from the equipment and cables. One spilled drink ends the music. Never leave the post.",
    appliesTo: "PARTY",
  },
  {
    area: "Security",
    name: "Back door",
    brothersRequired: 0,
    brothersMax: 1,
    brothersNote: "if needed",
    description: "Keep the back door shut to guests and clear as an exit.",
    appliesTo: "PARTY",
  },
  {
    area: "Facilities",
    name: "Washroom line",
    brothersRequired: 1,
    description:
      "Keep the washroom line orderly, one guest in and one out. Call security on any suspicion, and the relief runner for water.",
    appliesTo: "PARTY",
  },
  {
    area: "Utility",
    name: "Relief runner",
    brothersRequired: 1,
    brothersMax: 2,
    description:
      "Cover any post whose brother has to step away, so keep your phone in hand. Bring the DJ drinks and keep water stocked. Help coat check for the last 15 minutes.",
    appliesTo: "PARTY",
  },
  {
    area: "Utility",
    name: "Photographer",
    brothersRequired: 1,
    description:
      "Film and photograph the night for the events account: the crowd, the DJ, the setup. Keep shooting all night.",
    appliesTo: "PARTY",
  },
  {
    area: "Utility",
    name: "Punch maker",
    brothersRequired: 0,
    brothersMax: 1,
    brothersNote: "can be incorporated into the relief runner if there are not enough brothers",
    description:
      "Mix the punch to the Beverage doc's recipe when a bar runs low. Spirit and punch first, stir, then the soda, ice last. Never add extra spirit.",
    appliesTo: "PARTY",
  },
];

export const DARTY_JOB_POSTS: JobPostSeed[] = [
  {
    area: "Security",
    name: "DJ guard",
    brothersRequired: 2,
    description:
      "Keep everyone off the stage and away from the equipment and cables. Never leave the post.",
    appliesTo: "DARTY",
  },
  {
    area: "Bar",
    name: "Bar",
    brothersRequired: 2,
    description:
      "Half cups only, water always out. Watch every cup and refuse anyone who has had enough.",
    appliesTo: "DARTY",
  },
  {
    area: "Inside",
    name: "Hallway guard",
    brothersRequired: 1,
    description:
      "Guests stay outside and use the ground-floor washroom only. Rotate every 30 minutes so the post never wears one brother out.",
    appliesTo: "DARTY",
  },
];

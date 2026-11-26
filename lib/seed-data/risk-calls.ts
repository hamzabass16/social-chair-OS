/**
 * The house's three risk calls, from the Manual's Risk Management & Safety
 * section. The Manual is canonical; this is the app's copy, seeded into
 * `risk_call` and rebuilt with `npm run db:reseed-risk-calls` when the Manual
 * changes — the same arrangement as the job posts.
 */

export type RiskCallKey = "POLICE" | "EVACUATE" | "FIGHT";

export type RiskCallSeed = {
  key: RiskCallKey;
  call: string;
  meaning: string;
  action: string;
};

export const RISK_CALLS: RiskCallSeed[] = [
  {
    key: "POLICE",
    call: "Cover Cover Cover",
    meaning: "Police at the door",
    action:
      "The bars cover the alcohol, the music goes down, and security keeps the room calm; anyone who wants to leave may leave at any time, through the back door. Br. Risk speaks to the police; nobody else engages.",
  },
  {
    key: "EVACUATE",
    call: "Exit Exit Exit",
    meaning: "Evacuation",
    action:
      "Any brother may call it, without asking. Music off, lights on, every door open. Everyone out and across the street. Br. Risk calls 911.",
  },
  {
    key: "FIGHT",
    call: "Code Red",
    meaning: "Fight or physical altercation",
    action:
      "Security goes straight there, takes everyone involved outside, and calms it down there. Nobody involved comes back in.",
  },
];

/**
 * **Never shown without Cover Cover Cover.** Holding guests inside against their
 * will is not something the house can do, and the Manual's police procedure
 * says so. The line is appended wherever the call appears, not stored with it,
 * so no edit to the call's wording can drop it.
 */
export const GUESTS_MAY_LEAVE = "Guests may leave at any time — calmly, through the back door.";

/**
 * The call's action as it is shown and exported: Cover always says guests may
 * leave. The line is added only when the wording does not already say it:
 * never twice, never not.
 */
export function riskCallText(call: { key: string; action: string }) {
  if (call.key !== "POLICE" || /may leave at any time/i.test(call.action)) return call.action;
  return `${call.action} ${GUESTS_MAY_LEAVE}`;
}

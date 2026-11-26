/**
 * The pre-doors checklist, in the order the Manual's T−0 run sheet reaches
 * each item, with the times and owners it gives. SPEC module 7.
 *
 * Each is ticked by the operator holding the phone and attributed to the
 * brother who did it. Keys are stable: progress rows point at them.
 *
 * "Roster 100% filled" is deliberately absent. It is derived from the roster
 * builder rather than ticked — the app already knows it, and a tick would go
 * stale the moment someone drops a post.
 */
import { GUESTS_MAY_LEAVE } from "@/lib/seed-data/risk-calls";

export type PreDoorsItem = {
  key: string;
  title: string;
  detail: string;
  /** From the run sheet. Absent where the Manual gives none. */
  time?: string;
  owner?: string;
};

export const PRE_DOORS_ITEMS: PreDoorsItem[] = [
  {
    key: "cash-float",
    title: "Cash float counted",
    detail: "For refunds and change. Card reader tested.",
    time: "7:30 PM",
    owner: "SC + Br. Treasurer",
  },
  {
    key: "coat-check",
    title: "Coat check supplies confirmed",
    detail: "Wristbands, markers and hangers, at the station.",
    time: "8:00 PM",
  },
  {
    key: "water",
    title: "Water stocked",
    detail: "At every bar and at the door.",
  },
  {
    key: "egress",
    title: "Egress check",
    detail:
      "Walk every floor. Every occupied area has a clear exit, and every lock on an exit route opens from inside without a key.",
    time: "8:30 PM",
    owner: "SC + Br. Risk",
  },
  {
    key: "bar-briefing",
    title: "Bars briefed on spiking and the half cup",
    detail: "Watch every cup, refuse a guest who has had enough, half cups only.",
    time: "9:00 PM",
    owner: "Br. Risk",
  },
  {
    key: "risk-calls",
    title: "Br. Risk briefed all three calls",
    detail: `At the pre-party meeting, each with its action. Cover Cover Cover, police at the door: ${GUESTS_MAY_LEAVE} Exit Exit Exit, evacuation. Code Red, a fight.`,
    time: "9:00 PM",
    owner: "Br. Risk",
  },
  {
    key: "drills",
    title: "Drills run",
    detail: "Police at the door, evacuation, and a fight: all three run, not just described.",
    time: "9:30 PM",
    owner: "Br. Risk",
  },
];

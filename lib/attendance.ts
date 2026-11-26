/*
 * Who was in the house. Two sources can say: the ticketing scanner's check-ins,
 * once that system is live, and the door clicker's counts a chair types in
 * after doors close. One rule for both, used by the event page and Analytics,
 * so the two never disagree about an event. Pure; `npm run check:formula`
 * covers it.
 */

export type DoorCount = "doorGirls" | "doorGuys" | "sororityGirls";

export type DoorCounts = Record<DoorCount, number | null>;

const DOOR_COUNTS: readonly DoorCount[] = ["doorGirls", "doorGuys", "sororityGirls"];

export type AttendanceSource = "SCANNER" | "DOOR";

/**
 * The scanner's check-ins as a headcount, or null when no row has one: no
 * check-in is no figure, which is not the same as nobody came.
 */
export function checkedInHeadcount(guests: { checkedInAt: Date | null; guys: number; girls: number }[]): number | null {
  const scanned = guests.filter((guest) => guest.checkedInAt !== null);
  return scanned.length > 0 ? scanned.reduce((n, guest) => n + guest.guys + guest.girls, 0) : null;
}

export type Attendance =
  | { value: null; source: null }
  | {
      value: number;
      source: AttendanceSource;
      /** The door counts not yet entered, when the figure is a hand count built without them. */
      missing: DoorCount[];
      /** The hand count, when the scanner's figure is shown and the two disagree. */
      disagreement: number | null;
    };

/**
 * The scanner's check-ins, when there are any: that figure is the record, and a
 * hand count that disagrees is named beside it, never averaged in. With no
 * check-ins, the hand count: door girls + door guys + sorority girls, as soon
 * as either door count is in, with every count still missing named so a half
 * count never passes as the full one. A party with no sorority girls records
 * 0, not a blank: a blank is not yet counted. Sorority girls alone are not a
 * door count.
 */
export function attendance(checkedIn: number | null, door: DoorCounts): Attendance {
  const entered = door.doorGirls !== null || door.doorGuys !== null;
  const handCount = entered ? (door.doorGirls ?? 0) + (door.doorGuys ?? 0) + (door.sororityGirls ?? 0) : null;
  if (checkedIn !== null) {
    return {
      value: checkedIn,
      source: "SCANNER",
      missing: [],
      disagreement: handCount !== null && handCount !== checkedIn ? handCount : null,
    };
  }
  if (handCount === null) return { value: null, source: null };
  return {
    value: handCount,
    source: "DOOR",
    missing: DOOR_COUNTS.filter((key) => door[key] === null),
    disagreement: null,
  };
}

const MISSING_LABEL: Record<DoorCount, string> = { doorGirls: "door girls", doorGuys: "door guys", sororityGirls: "sorority girls" };

/** The sentence under the figure: where it came from, and what is wrong with it if anything. */
export function describeAttendance(result: Attendance): string | null {
  if (result.source === null) return null;
  if (result.source === "SCANNER") {
    return result.disagreement === null
      ? "Scanner check-ins."
      : `Scanner check-ins. The hand count at the door says ${result.disagreement.toLocaleString()}: the two disagree.`;
  }
  const names = result.missing.map((key) => MISSING_LABEL[key]);
  const missing = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
  return missing ? `Counted by hand at the door. ${missing[0].toUpperCase()}${missing.slice(1)} not yet entered.` : "Counted by hand at the door.";
}

/** A hand count still missing one of its two door counts, or a scanner figure the hand count disputes. */
export function attendanceNeedsAttention(result: Attendance) {
  return result.source !== null && (result.missing.length > 0 || result.disagreement !== null);
}

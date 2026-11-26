/**
 * The example Manual's Annual Party Calendar, the fallback for a Manual that
 * does not parse. Themes rotate year to year; the
 * timing does not. Used by the wizard to flag when a chosen date lands in a
 * slot that historically carries a specific theme.
 *
 * `months` is 1-12. A slot may span two months.
 */
export type CalendarSlot = {
  name: string;
  theme: string;
  months: number[];
  when: string;
  purpose: string;
  type: "PARTY" | "DARTY";
};

export const ANNUAL_CALENDAR: CalendarSlot[] = [
  {
    name: "Summer Darties",
    theme: "Recurring, e.g. a lawn games day",
    months: [5, 6, 7, 8],
    when: "Spring / Summer",
    purpose: "Daytime, outdoor. Built around rush.",
    type: "DARTY",
  },
  {
    name: "Neon Night",
    theme: "Neon, glow sticks",
    months: [9],
    when: "Early September",
    purpose: "Welcome week. The first impression on the incoming year.",
    type: "PARTY",
  },
  {
    name: "Beach Party",
    theme: "Beachwear",
    months: [9],
    when: "Late September",
    purpose: "The first party the new members help run.",
    type: "PARTY",
  },
  {
    name: "Halloween Night",
    theme: "Costumes",
    months: [10],
    when: "Late October, the Friday before Halloween",
    purpose: "Usually the largest night of the fall term.",
    type: "PARTY",
  },
  {
    name: "Masquerade",
    theme: "Masks, dressy",
    months: [11],
    when: "Mid-November, after midterms",
    purpose: "Late-fall event after exams.",
    type: "PARTY",
  },
  {
    name: "Decades Night",
    theme: "70s to 2000s",
    months: [1],
    when: "Late January",
    purpose: "First party of the winter term.",
    type: "PARTY",
  },
  {
    name: "Toga Party",
    theme: "Togas",
    months: [3],
    when: "Early March",
    purpose: "Last big party before finals.",
    type: "PARTY",
  },
  {
    name: "Spring Darty",
    theme: "Pastels",
    months: [4],
    when: "April, after classes end",
    purpose: "The year's send-off, outdoors.",
    type: "DARTY",
  },
  {
    name: "House Night",
    theme: "Brothers vote",
    months: [9, 10, 11, 12, 1, 2, 3, 4],
    when: "Throughout",
    purpose: "Brothers and close friends. Low-effort, high-frequency.",
    type: "PARTY",
  },
];

/** Slots whose month matches, excluding the catch-all House Night. */
export function slotsForDate(date: string) {
  const month = Number(date.slice(5, 7));
  return ANNUAL_CALENDAR.filter(
    (slot) => slot.name !== "House Night" && slot.months.includes(month),
  );
}

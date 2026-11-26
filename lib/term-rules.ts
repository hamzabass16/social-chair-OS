/*
 * Term rollover, pure: the next term's defaults, and the alerts that keep the
 * app from quietly running on last year's term. `npm run check:calendar`
 * covers it.
 */

type TermLike = { label: string; startsOn: string; endsOn: string; isActive?: boolean };

/** One year on, in date arithmetic that never reads a clock: 29 February becomes 28. */
export function nextYear(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const year = y + 1;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = m === 2 && d === 29 && !leap ? 28 : d;
  return `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** "2026-27" → "2027-28"; "Fall 2026" → "Fall 2027". Any other label gets " (next)". */
export function nextLabel(label: string) {
  const range = label.match(/^(.*?)(\d{4})(\s*[-–/]\s*)(\d{4}|\d{2})(?!\d)(.*)$/);
  if (range) {
    const [, before, first, sep, second, after] = range;
    const start = Number(first) + 1;
    const end = second.length === 2 ? String((Number(second) + 1) % 100).padStart(2, "0") : String(Number(second) + 1);
    return `${before}${start}${sep}${end}${after}`;
  }
  const single = label.match(/^(.*?)(\d{4})(.*)$/);
  if (single) return `${single[1]}${Number(single[2]) + 1}${single[3]}`;
  return `${label} (next)`;
}

/** The term after `previous`: its label and dates a year on. A single confirmation. */
export function nextTermDefaults(previous: TermLike) {
  return { label: nextLabel(previous.label), startsOn: nextYear(previous.startsOn), endsOn: nextYear(previous.endsOn) };
}

export const ROLLOVER_WARNING_DAYS = 30;

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** What the dashboard says about terms today, if anything. */
export function termAlert(terms: TermLike[], today: string): { kind: "uncovered" } | { kind: "ending"; label: string; endsOn: string; daysLeft: number } | null {
  if (!terms.some((term) => term.startsOn <= today && today <= term.endsOn)) return { kind: "uncovered" };
  const active = terms.find((term) => term.isActive);
  if (!active) return null;
  const daysLeft = days(today, active.endsOn);
  const next = terms.some((term) => term.startsOn > active.startsOn);
  if (!next && daysLeft >= 0 && daysLeft <= ROLLOVER_WARNING_DAYS) return { kind: "ending", label: active.label, endsOn: active.endsOn, daysLeft };
  return null;
}

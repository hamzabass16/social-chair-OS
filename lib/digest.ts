import {
  formatTimeOfDay,
  houseDaysUntil,
  houseTime,
  offsetLabel,
  offsetSlug,
} from "@/lib/timeline";

/*
 * The daily digest, as a notification. Pure — instants in, text out — so
 * `npm run check:time` runs it under four zones.
 *
 * **Sent only when there is something to do:** an overdue task, a task due
 * today, the night itself, a hard deadline inside 48 hours, or results waiting
 * to be imported. A notification every morning that says nothing trains the
 * chair to swipe them all away.
 *
 * **Lock-screen text is titles and counts only.** Task titles come from the
 * Manual's templates; no guest name, number or payment ever goes in.
 */

export type DigestEvent = { id: string; name: string; date: string };
export type DigestTask = {
  title: string;
  dayOffset: number;
  timeOfDay: string | null;
  dueAt: Date | null;
  isHardDeadline: boolean;
  done: boolean;
  event: DigestEvent;
};

export type Digest = { title: string; body: string; url: string };

const SOON_MS = 48 * 60 * 60 * 1000;

const tDate = (task: DigestTask) => `/timeline/${offsetSlug(task.dayOffset)}?event=${task.event.id}`;

function list(items: string[], shown = 2) {
  const head = items.slice(0, shown).join("; ");
  return items.length > shown ? `${head} +${items.length - shown} more` : head;
}

export function buildDigest(
  input: { tasks: DigestTask[]; unimported: DigestEvent[] },
  now: Date = new Date(),
): Digest | null {
  const offsetToday = (event: DigestEvent) => -houseDaysUntil(event.date, now);
  const byDue = (a: DigestTask, b: DigestTask) =>
    (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity);

  const open = input.tasks.filter((task) => !task.done);
  const overdue = open
    .filter((task) => task.dayOffset < offsetToday(task.event))
    .sort((a, b) => a.dayOffset - b.dayOffset || byDue(a, b));
  const today = open.filter((task) => task.dayOffset === offsetToday(task.event)).sort(byDue);
  const tonight = today.find((task) => offsetToday(task.event) === 0)?.event;
  const nextHard = open
    .filter((task) => task.isHardDeadline && task.dueAt && task.dueAt > now && !today.includes(task))
    .sort(byDue)[0];
  const hardSoon = nextHard && nextHard.dueAt!.getTime() - now.getTime() <= SOON_MS ? nextHard : undefined;

  if (!tonight && overdue.length === 0 && today.length === 0 && !hardSoon && input.unimported.length === 0) {
    return null;
  }

  const lines: string[] = [];
  if (tonight) {
    const sheet = today.filter((task) => task.event.id === tonight.id && task.timeOfDay);
    if (sheet.length > 0) {
      lines.push(`Run sheet: ${list(sheet.map((task) => `${formatTimeOfDay(task.timeOfDay)} ${task.title}`), 3)}`);
    }
  }
  if (overdue.length > 0) {
    lines.push(`${overdue.length} overdue: ${list(overdue.map((task) => task.title))}`);
  }
  const rest = tonight ? today.filter((task) => task.event.id !== tonight.id || !task.timeOfDay) : today;
  if (rest.length > 0) {
    lines.push(
      `Today: ${list(
        rest.map((task) =>
          [task.title, formatTimeOfDay(task.timeOfDay), task.isHardDeadline && "hard deadline"].filter(Boolean).join(", "),
        ),
      )}`,
    );
  }
  if (nextHard && (hardSoon || lines.length > 0)) {
    lines.push(`Next hard deadline: ${nextHard.title}, ${houseTime(nextHard.dueAt!, "EEE h:mm a")}`);
  }
  if (input.unimported.length > 0) {
    lines.push(`Import results: ${input.unimported.map((event) => event.name).join(", ")}`);
  }

  // Which event the day is about, for the title.
  const focus = tonight ?? (overdue[0] ?? today[0] ?? hardSoon)?.event;
  const title = tonight
    ? `${tonight.name} tonight`
    : focus
      ? `${focus.name} · ${offsetLabel(offsetToday(focus))} today`
      : "Results to import";

  // The tap lands where the first thing to do is.
  const url = tonight
    ? `/timeline/0?event=${tonight.id}`
    : overdue[0]
      ? tDate(overdue[0])
      : today[0]
        ? tDate(today[0])
        : hardSoon
          ? tDate(hardSoon)
          : `/events/${input.unimported[0].id}`;

  return { title, body: lines.join("\n").slice(0, 480), url };
}

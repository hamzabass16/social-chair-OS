import "server-only";

import { asc, eq, isNull } from "drizzle-orm";

import { db } from "@/lib/db";
import { riskCalls, standardItems, syncChanges, taskTemplates } from "@/lib/db/schema";
import { slug } from "@/lib/slug";
import { HANDOVER_ITEMS, type HandoverGroup, type HandoverItem } from "@/lib/seed-data/handover-items";
import { PRE_DOORS_ITEMS, type PreDoorsItem } from "@/lib/seed-data/pre-doors-items";
import { SUMMER_ITEMS, type SummerItem } from "@/lib/seed-data/summer-items";
import { readStandard, writeStandard, type Column } from "@/lib/sync-datasets";
import type { Fields, Item } from "@/lib/sync-engine";
import { clean, dayOf, handoverSentence, preDoorsSentence, q, riskSentence, runwaySentence, summerSentence } from "@/lib/owned-sentences";
import { EVENT_CLOCK, formatTimeOfDay } from "@/lib/timeline";

/*
 * The six sections the Manual describes in prose — the runway, the event-day
 * checks, the risk calls, the shift times, the summer steps and the handover
 * steps. For these the app is the working copy and the Manual the written
 * record: they are edited here, every change is recorded in the Manual with a
 * sentence to paste and a Change Log line, and a change made in the Manual is
 * flagged for the app to check. The app verifies the Change Log line, not the
 * prose, which it cannot read.
 *
 * Code seeds fill a fresh install only. Once a standard has rows — even every
 * one retired — nothing in code writes to it again.
 */

export type OwnedDataset = {
  key: "runway" | "pre-doors" | "risk-calls" | "shifts" | "summer-checklist" | "handover";
  label: string;
  columns: Column[];
  /** A fixed set: edit, never add or remove. */
  fixedSet?: boolean;
  /** The Manual section (a SEEDED_SECTIONS key) that records a change to this item. */
  sectionOf(item: Fields): string;
  readApp(): Promise<Item[]>;
  /** Writes one item; a null key adds. Returns the item's key. A null item retires. */
  writeApp(key: string | null, fields: Fields | null): Promise<string>;
  describe(fields: Fields): string;
  /**
   * The sentence to paste into the Manual, in the Manual's own style.
   * `inManual`: whether the Manual's section has a line with the old item's
   * title; without one, a change reads as an addition.
   */
  sentence(before: Fields | null, after: Fields | null, inManual: boolean): string;
  /** What the Manual's line would be found by: the item's title, or a risk call's call. */
  titleOf(fields: Fields): string;
};


/* ── A store seeded from code once, then data ── */

async function seededStandard<T>(dataset: string, seed: T[], toItem: (entry: T, index: number) => Item) {
  const any = await db.query.standardItems.findFirst({ where: eq(standardItems.dataset, dataset), columns: { id: true } });
  if (!any) {
    const items = seed.map(toItem);
    await db
      .insert(standardItems)
      .values(items.map((item, index) => ({ dataset, key: item.key, fields: item.fields, sortOrder: index })))
      .onConflictDoNothing();
  }
  return readStandard(dataset);
}

async function writeSeeded(dataset: string, key: string | null, fields: Fields | null, keyOf: (fields: Fields) => string) {
  const target = key ?? keyOf(fields!);
  if (!key && (await readStandard(dataset)).some((item) => item.key === target)) throw new Error("The standard already has that item.");
  if (!fields) {
    await writeStandard(dataset, target, null, null);
    return target;
  }
  // Keep what the editor does not show (a summer step's link, a handover step's steps).
  const existing = key ? (await readStandard(dataset)).find((item) => item.key === key) : null;
  await writeStandard(dataset, target, { key: target, fields: { ...(existing?.fields ?? {}), ...fields } }, null);
  return target;
}

/* ── The runway: party and darty task templates ── */


const runway: OwnedDataset = {
  key: "runway",
  label: "Runway",
  columns: [
    { field: "appliesTo", label: "Event type", kind: "select", options: ["PARTY", "DARTY"] },
    { field: "dayOffset", label: "Day (−14 to 0)", kind: "number" },
    { field: "timeOfDay", label: "Time, 24h, or blank", kind: "text" },
    { field: "title", label: "Task", kind: "text" },
    { field: "detail", label: "Detail", kind: "textarea" },
    { field: "defaultOwnerRole", label: "Owner", kind: "text" },
    { field: "isHardDeadline", label: "Hard deadline", kind: "boolean" },
    { field: "isPost", label: "Publishes something", kind: "boolean" },
  ],
  // After the party, the Manual writes the runway as Teardown's bullets.
  sectionOf: (f) => (Number(f.dayOffset) === 0 ? "event-day" : Number(f.dayOffset) > 0 ? "teardown" : "task-templates"),
  async readApp() {
    const rows = await db.query.taskTemplates.findMany({
      where: isNull(taskTemplates.retiredAt),
      orderBy: [asc(taskTemplates.appliesTo), asc(taskTemplates.dayOffset), asc(taskTemplates.sortOrder)],
    });
    return rows.map((t) => ({
      key: t.id,
      fields: { appliesTo: t.appliesTo, dayOffset: t.dayOffset, timeOfDay: t.timeOfDay, title: t.title, detail: t.detail ?? "", defaultOwnerRole: t.defaultOwnerRole ?? "", isHardDeadline: t.isHardDeadline, isPost: t.isPost },
    }));
  },
  async writeApp(key, fields) {
    if (!fields) {
      await db.update(taskTemplates).set({ retiredAt: new Date() }).where(eq(taskTemplates.id, key!));
      return key!;
    }
    const time = clean(fields.timeOfDay);
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Write the time as 24-hour, like 19:30, or leave it blank.");
    const offset = Number(fields.dayOffset);
    if (!Number.isInteger(offset) || offset < -30 || offset > 3) throw new Error("The day is a whole number from −30 to 3; 0 is event day.");
    const values = {
      appliesTo: (fields.appliesTo === "DARTY" ? "DARTY" : "PARTY") as "PARTY" | "DARTY",
      dayOffset: offset,
      timeOfDay: time || null,
      title: clean(fields.title),
      detail: clean(fields.detail) || null,
      defaultOwnerRole: clean(fields.defaultOwnerRole) || null,
      isHardDeadline: fields.isHardDeadline === true,
      isPost: fields.isPost === true,
    };
    if (!values.title) throw new Error("Give the task a title.");
    if (key) {
      await db.update(taskTemplates).set(values).where(eq(taskTemplates.id, key));
      return key;
    }
    const [row] = await db.insert(taskTemplates).values({ ...values, sortOrder: 1_000 }).returning({ id: taskTemplates.id });
    return row.id;
  },
  describe: (f) => `${clean(f.title)} (${dayOf(f)})`,
  sentence: runwaySentence,
  titleOf: (f) => clean(f.title),
};

/* ── The event-day checks (pre-doors) ── */


const preDoors: OwnedDataset = {
  key: "pre-doors",
  label: "Event-day checks (pre-doors)",
  columns: [
    { field: "title", label: "Check", kind: "text" },
    { field: "detail", label: "What done looks like", kind: "textarea" },
    { field: "time", label: "Time, as the run sheet writes it", kind: "text" },
    { field: "owner", label: "Owner", kind: "text" },
  ],
  sectionOf: () => "event-day",
  readApp: () => seededStandard("pre-doors", PRE_DOORS_ITEMS, (p: PreDoorsItem) => ({ key: p.key, fields: { title: p.title, detail: p.detail, time: p.time ?? "", owner: p.owner ?? "" } })),
  writeApp: (key, fields) => writeSeeded("pre-doors", key, fields, (f) => slug(String(f.title))),
  describe: (f) => clean(f.title),
  sentence: preDoorsSentence,
  titleOf: (f) => clean(f.title),
};

/* ── The risk calls ── */


const risk: OwnedDataset = {
  key: "risk-calls",
  label: "Risk calls",
  columns: [
    { field: "call", label: "The call", kind: "text" },
    { field: "meaning", label: "What it means", kind: "text" },
    { field: "action", label: "What everyone does", kind: "textarea" },
  ],
  sectionOf: () => "risk-calls",
  async readApp() {
    const rows = await db.query.riskCalls.findMany({ where: isNull(riskCalls.retiredAt), orderBy: [asc(riskCalls.sortOrder)] });
    return rows.map((r) => ({ key: r.key, fields: { call: r.call, meaning: r.meaning, action: r.action } }));
  },
  async writeApp(key, fields) {
    if (!fields) {
      await db.update(riskCalls).set({ retiredAt: new Date() }).where(eq(riskCalls.key, key!));
      return key!;
    }
    const values = { call: clean(fields.call), meaning: clean(fields.meaning), action: clean(fields.action) };
    if (!values.call) throw new Error("Name the call.");
    if (key) {
      await db.update(riskCalls).set({ ...values, retiredAt: null }).where(eq(riskCalls.key, key));
      return key;
    }
    const newKey = slug(values.call);
    const taken = await db.query.riskCalls.findFirst({ where: eq(riskCalls.key, newKey) });
    if (taken && !taken.retiredAt) throw new Error("The standard already has that call.");
    if (taken) {
      // A retired call of the same name comes back with the new wording.
      await db.update(riskCalls).set({ ...values, retiredAt: null }).where(eq(riskCalls.key, newKey));
      return newKey;
    }
    const count = (await db.query.riskCalls.findMany({ columns: { id: true } })).length;
    await db.insert(riskCalls).values({ key: newKey, ...values, sortOrder: count });
    return newKey;
  },
  describe: (f) => `The ${q(f.call)} call`,
  sentence: riskSentence,
  titleOf: (f) => clean(f.call),
};

/* ── The shift times ── */

const clockOf = (type: "PARTY" | "DARTY") => {
  const c = EVENT_CLOCK[type];
  return { type, doorsOpen: c.doorsOpen, doorsClose: c.doorsClose, shift1Starts: c.shifts[0].startsAt, shift1Ends: c.shifts[0].endsAt, shift2Starts: c.shifts[1].startsAt, shift2Ends: c.shifts[1].endsAt };
};
const t = (value: unknown) => formatTimeOfDay(String(value));

const shifts: OwnedDataset = {
  key: "shifts",
  label: "Shift times",
  fixedSet: true,
  columns: [
    { field: "doorsOpen", label: "Doors open, 24h", kind: "text" },
    { field: "doorsClose", label: "Doors close, 24h", kind: "text" },
    { field: "shift1Starts", label: "Shift 1 starts", kind: "text" },
    { field: "shift1Ends", label: "Shift 1 ends", kind: "text" },
    { field: "shift2Starts", label: "Shift 2 starts", kind: "text" },
    { field: "shift2Ends", label: "Shift 2 ends", kind: "text" },
  ],
  sectionOf: () => "shifts",
  readApp: () =>
    seededStandard("shifts", ["PARTY", "DARTY"] as const, (type) => {
      const { type: _type, ...fields } = clockOf(type);
      void _type;
      return { key: type, fields };
    }),
  async writeApp(key, fields) {
    if (!key || !fields) throw new Error("The shift times are a fixed pair per event type: edit them, never add or remove.");
    for (const value of Object.values(fields)) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))) throw new Error("Write each time as 24-hour, like 22:00.");
    return writeSeeded("shifts", key, fields, () => key);
  },
  describe: () => "Shift times",
  titleOf: () => "Two shifts",
  sentence(_before, after) {
    const f = after!;
    return `Under Job Structure & Roster, the shift times: Two shifts: ${t(f.shift1Starts)}–${t(f.shift1Ends)} and ${t(f.shift2Starts)}–${t(f.shift2Ends)}. Doors ${t(f.doorsOpen)} to ${t(f.doorsClose)}.`;
  },
};

/** An event type's doors and shifts: the app's standard, the code's clock before it has one. */
export async function loadEventClock(type: "PARTY" | "DARTY") {
  const item = (await shifts.readApp()).find((entry) => entry.key === type);
  const f = item?.fields ?? clockOf(type);
  return {
    doorsOpen: String(f.doorsOpen),
    doorsClose: String(f.doorsClose),
    shifts: [
      { label: "Shift 1", startsAt: String(f.shift1Starts), endsAt: String(f.shift1Ends) },
      { label: "Shift 2", startsAt: String(f.shift2Starts), endsAt: String(f.shift2Ends) },
    ],
  };
}

/* ── The summer steps ── */

const summer: OwnedDataset = {
  key: "summer-checklist",
  label: "Summer steps",
  columns: [
    { field: "title", label: "Step", kind: "text" },
    { field: "detail", label: "Detail", kind: "textarea" },
    { field: "for", label: "For", kind: "select", options: ["ALL", "NEW", "RETURNING"] },
  ],
  sectionOf: () => "summer-checklist",
  readApp: () =>
    seededStandard("summer-checklist", SUMMER_ITEMS, (item: SummerItem) => ({
      key: item.key,
      fields: { title: item.title, detail: item.detail ?? "", for: item.for, link: item.link ? JSON.stringify(item.link) : null, meeting: item.meeting ? JSON.stringify(item.meeting) : null },
    })),
  writeApp: (key, fields) => writeSeeded("summer-checklist", key, fields, (f) => slug(String(f.title))),
  describe: (f) => clean(f.title),
  sentence: summerSentence,
  titleOf: (f) => clean(f.title),
};

/** The summer steps as the checklist uses them. */
export async function loadSummerItems(): Promise<SummerItem[]> {
  const items = await summer.readApp();
  return items.map((item) => ({
    key: item.key,
    title: String(item.fields.title),
    detail: clean(item.fields.detail) || undefined,
    for: (item.fields.for as SummerItem["for"]) ?? "ALL",
    link: item.fields.link ? JSON.parse(String(item.fields.link)) : undefined,
    meeting: item.fields.meeting ? JSON.parse(String(item.fields.meeting)) : undefined,
  }));
}

/* ── The handover steps ── */

const handover: OwnedDataset = {
  key: "handover",
  label: "Handover steps",
  columns: [
    { field: "group", label: "Group", kind: "select", options: ["In the app", "External accounts", "Role accounts", "Incoming chair"] },
    { field: "title", label: "Step", kind: "text" },
    { field: "why", label: "Why, and how", kind: "textarea" },
  ],
  sectionOf: () => "handover",
  readApp: () =>
    seededStandard("handover", HANDOVER_ITEMS, (item: HandoverItem) => ({
      key: item.key,
      fields: { group: item.group, title: item.title, why: item.why, href: item.href ?? null, warning: item.warning ?? null, steps: item.steps ? JSON.stringify(item.steps) : null },
    })),
  writeApp: (key, fields) => writeSeeded("handover", key, fields, (f) => slug(String(f.title))),
  describe: (f) => clean(f.title),
  sentence: handoverSentence,
  titleOf: (f) => clean(f.title),
};

/** The handover template, as each new handover copies it. */
export async function loadHandoverTemplate(): Promise<HandoverItem[]> {
  const items = await handover.readApp();
  return items.map((item) => ({
    key: item.key,
    group: String(item.fields.group) as HandoverGroup,
    title: String(item.fields.title),
    why: clean(item.fields.why),
    href: clean(item.fields.href) || undefined,
    warning: clean(item.fields.warning) || undefined,
    steps: item.fields.steps ? JSON.parse(String(item.fields.steps)) : undefined,
  }));
}

/** The pre-doors standard, as a new event's checklist copies it. */
export async function loadPreDoorsStandard(): Promise<PreDoorsItem[]> {
  const items = await preDoors.readApp();
  return items.map((item) => ({ key: item.key, title: String(item.fields.title), detail: clean(item.fields.detail), time: clean(item.fields.time) || undefined, owner: clean(item.fields.owner) || undefined }));
}

export const OWNED: OwnedDataset[] = [runway, preDoors, risk, shifts, summer, handover];
export const findOwned = (key: string) => OWNED.find((dataset) => dataset.key === key) ?? null;

/** Which owned standards a Manual section records. */
export const OWNED_BY_SECTION: Record<string, OwnedDataset["key"][]> = {
  "task-templates": ["runway"],
  "event-day": ["runway", "pre-doors"],
  "risk-calls": ["risk-calls"],
  shifts: ["shifts"],
  "summer-checklist": ["summer-checklist"],
  handover: ["handover"],
};

/** Whether a standard has been edited in the app: a reseed from code must then refuse. */
export async function editedInApp(dataset: string) {
  return Boolean(await db.query.syncChanges.findFirst({ where: eq(syncChanges.dataset, dataset), columns: { id: true } }));
}

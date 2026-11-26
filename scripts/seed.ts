/**
 * Seeds a fresh database from the mirrored Drive specification in context/.
 *
 * **Purely additive, by design.** No delete, truncate, drop, or overwrite: every
 * insert is guarded on identity, so re-running is a no-op and pointing it at the
 * wrong branch costs nothing. That is why it has no --env guard where
 * db:migrate does — the blast radius is zero rather than merely unlikely. Keep
 * it that way; anything destructive added here needs the same treatment as
 * migrate.
 *
 *   npm run db:seed
 */
import "./env";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { and, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { houseDay } from "@/lib/timeline";
import {
  allowedEmails,
  brothers,
  eventMetrics,
  events,
  jobPostTemplates,
  riskCalls,
  pricingRuleTemplates,
  settings,
  taskTemplates,
  terms,
} from "@/lib/db/schema";
import { DARTY_JOB_POSTS, PARTY_JOB_POSTS } from "@/lib/seed-data/job-posts";
import { RISK_CALLS } from "@/lib/seed-data/risk-calls";
import { PRICING_RULES } from "@/lib/seed-data/pricing";
import { DARTY_TASKS, PARTY_TASKS, taskTemplateRows } from "@/lib/seed-data/task-templates";

const CONTEXT = join(process.cwd(), "context", "guestlists");

/* ── CSV ─────────────────────────────────────────────────────────────────── */

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function readCsv(name: string) {
  const rows = parseCsv(readFileSync(join(CONTEXT, `${name}.csv`), "utf8"));
  const header = rows[0].map((cell) => cell.trim());
  return rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    header.forEach((key, index) => (record[key] = (row[index] ?? "").trim()));
    return record;
  });
}

const toNumber = (value: string) => {
  const parsed = Number(value.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

/* ── Roster ──────────────────────────────────────────────────────────────── */

/** The Instagram channel out-invites every brother, but it is not one. */
const CHANNEL = "@yourchapterevents";

/** A sheet can have "jordan lee". Fix wholly-lowercase tokens; leave McAllister. */
function tidyName(raw: string) {
  return raw
    .trim()
    .split(/\s+/)
    .map((token) =>
      token === token.toLowerCase()
        ? token.charAt(0).toUpperCase() + token.slice(1)
        : token,
    )
    .join(" ");
}

/** Known from the Manual's Footprints table. The rest is for the chair to fill. */
const GRAD_CLASS: Record<string, string> = {
  "Alex Example": "2027",
  "Sam Sample": "2029",
};

async function seedBrothers() {
  const names = new Map<string, string>();
  for (const row of readCsv("summary-total")) {
    const raw = row["Column 1"];
    if (!raw || raw.toLowerCase().includes(CHANNEL)) continue;
    const name = tidyName(raw);
    names.set(name.toLowerCase(), name);
  }
  // The example chairs from the Manual's Footprints table are brothers too.
  for (const name of Object.keys(GRAD_CLASS)) names.set(name.toLowerCase(), name);

  const existing = await db.query.brothers.findMany();
  const known = new Set(existing.map((b) => b.name.toLowerCase()));

  const toInsert = [...names.entries()]
    .filter(([key]) => !known.has(key))
    .map(([, name]) => ({ name, gradClass: GRAD_CLASS[name] ?? null }));

  if (toInsert.length > 0) await db.insert(brothers).values(toInsert);
  console.log(
    `brothers: ${toInsert.length} inserted, ${existing.length} already present`,
  );

  const all = await db.query.brothers.findMany();
  return new Map(all.map((brother) => [brother.name.toLowerCase(), brother]));
}

/* ── Terms ───────────────────────────────────────────────────────────────── */

const TERMS = [
  {
    label: "2025-26",
    startsOn: "2025-09-01",
    endsOn: "2026-08-31",
    chair: "Alex Example",
  },
  {
    label: "2026-27",
    startsOn: "2026-09-01",
    endsOn: "2027-08-31",
    chair: "Sam Sample",
  },
];

/** The term covering today is the active one; seeded years from now, none is, and the dashboard says so. */
const isActiveToday = (term: { startsOn: string; endsOn: string }) => {
  const today = houseDay();
  return term.startsOn <= today && today <= term.endsOn;
};

/* ── Historical events ───────────────────────────────────────────────────── */

const EVENTS = [
  {
    term: "2025-26",
    name: "Halloween Night",
    theme: "Costumes",
    date: "2025-10-17",
    floors: "TWO" as const,
    offset: "-04:00",
    csv: "halloween",
    notes:
      "Example event, from the invented demo guest list. Walk-in revenue is not captured in form data.",
  },
  {
    term: "2025-26",
    name: "Masquerade",
    theme: "Masquerade, masks",
    date: "2025-11-14",
    floors: "ONE" as const,
    offset: "-05:00",
    csv: "masquerade",
    notes: null,
  },
  {
    term: "2025-26",
    name: "Decades Night",
    theme: "70s to 2000s",
    date: "2026-01-09",
    floors: "TWO" as const,
    offset: "-05:00",
    csv: "decades",
    notes: null,
  },
  {
    term: "2025-26",
    name: "Toga Party",
    theme: "Togas",
    date: "2026-03-06",
    floors: "TWO" as const,
    offset: "-05:00",
    csv: "toga",
    notes: "Barely a two-floor party.",
  },
];

/** Headcount, not submission rows: one submission can bring twelve people. */
function headcount(csv: string) {
  let guys = 0;
  let girls = 0;
  for (const row of readCsv(csv)) {
    guys += toNumber(row["Total number of guys"]);
    girls += toNumber(row["Total number of girls"]);
  }
  return { guys, girls, total: guys + girls };
}

/** Approvals only ever existed in the ticketing system, so this tab is the
 *  only record of them. */
function approvals() {
  const map = new Map<string, { guests: number; revenue: number; invites: number }>();
  for (const row of readCsv("event-summary")) {
    if (!row["Event"]) continue;
    map.set(row["Event"], {
      guests: toNumber(row["Approved Guests"]),
      revenue: toNumber(row["Approved Revenue"]),
      invites: toNumber(row["Total Invites"]),
    });
  }
  return map;
}


/* ── Templates ───────────────────────────────────────────────────────────── */

/**
 * Templates define the current standard and are snapshotted onto each event at
 * creation. Seeded only when empty, so a chair's edits are never overwritten.
 */
async function seedTemplates() {
  const existingTasks = await db.$count(taskTemplates);
  if (existingTasks === 0) {
    await db.insert(taskTemplates).values(taskTemplateRows());
    console.log(
      `task templates: ${PARTY_TASKS.length} party, ${DARTY_TASKS.length} darty`,
    );
  } else {
    console.log(`task templates: ${existingTasks} already present`);
  }

  const existingPosts = await db.$count(jobPostTemplates);
  if (existingPosts === 0) {
    const all = [...PARTY_JOB_POSTS, ...DARTY_JOB_POSTS];
    await db.insert(jobPostTemplates).values(
      all.map((post, index) => ({
        area: post.area,
        name: post.name,
        brothersRequired: post.brothersRequired,
        brothersMax: post.brothersMax ?? post.brothersRequired,
        brothersNote: post.brothersNote ?? "",
        description: post.description,
        appliesTo: post.appliesTo,
        sortOrder: index,
      })),
    );
    console.log(
      `job post templates: ${PARTY_JOB_POSTS.length} party, ${DARTY_JOB_POSTS.length} darty`,
    );
  } else {
    console.log(`job post templates: ${existingPosts} already present`);
  }

  const existingCalls = await db.$count(riskCalls);
  if (existingCalls === 0) {
    await db.insert(riskCalls).values(RISK_CALLS.map((call, index) => ({ ...call, sortOrder: index })));
    console.log(`risk calls: ${RISK_CALLS.length}`);
  } else {
    console.log(`risk calls: ${existingCalls} already present`);
  }

  const existingRules = await db.$count(pricingRuleTemplates);
  if (existingRules === 0) {
    await db.insert(pricingRuleTemplates).values(
      PRICING_RULES.map((rule, index) => ({
        label: rule.label,
        unitPrice: rule.unitPrice,
        appliesToField: rule.appliesToField,
        sortOrder: index,
      })),
    );
    console.log(`pricing rules: ${PRICING_RULES.length} seeded`);
  } else {
    console.log(`pricing rules: ${existingRules} already present`);
  }
}

/* ── Run ─────────────────────────────────────────────────────────────────── */

async function main() {
  const existingSettings = await db.query.settings.findFirst();
  if (!existingSettings) {
    await db
      .insert(settings)
      .values({ houseName: "123 Example St.", houseCapacity: 500 });
    console.log("settings: created");
  } else {
    console.log("settings: already present");
  }

  const roster = await seedBrothers();
  await seedTemplates();

  for (const term of TERMS) {
    const chair = roster.get(term.chair.toLowerCase());
    const existing = await db.query.terms.findFirst({
      where: eq(terms.label, term.label),
    });
    if (existing) {
      console.log(`term ${term.label}: already present`);
      continue;
    }
    await db.insert(terms).values({
      label: term.label,
      startsOn: term.startsOn,
      endsOn: term.endsOn,
      socialChairBrotherId: chair?.id ?? null,
      isActive: isActiveToday(term),
    });
    console.log(`term ${term.label}: created (Br. ${term.chair})`);
  }

  const approved = approvals();

  for (const event of EVENTS) {
    const term = await db.query.terms.findFirst({
      where: eq(terms.label, event.term),
    });
    if (!term) throw new Error(`Missing term ${event.term}`);

    const existing = await db.query.events.findFirst({
      where: and(eq(events.termId, term.id), eq(events.name, event.name)),
    });
    if (existing) {
      console.log(`event ${event.name}: already present`);
      continue;
    }

    const counts = headcount(event.csv);
    const summary = approved.get(event.name);

    if (summary && summary.invites !== counts.total) {
      console.warn(
        `  note: ${event.name} — Event Summary tab says ${summary.invites} invites, ` +
          `guest rows total ${counts.total}. Seeding the row total.`,
      );
    }

    const [created] = await db
      .insert(events)
      .values({
        termId: term.id,
        name: event.name,
        theme: event.theme,
        date: event.date,
        type: "PARTY",
        floors: event.floors,
        status: "COMPLETE",
        doorsOpen: new Date(`${event.date}T22:00:00${event.offset}`),
        doorsClose: new Date(
          `${nextDay(event.date)}T01:00:00${event.offset}`,
        ),
        expectedGuests: counts.total,
      })
      .returning();

    await db.insert(eventMetrics).values({
      eventId: created.id,
      totalInvites: counts.total,
      girls: counts.girls,
      guys: counts.guys,
      approvedGuests: summary?.guests ?? null,
      approvedRevenue: summary ? summary.revenue.toFixed(2) : null,
      notes: event.notes,
    });

    console.log(
      `event ${event.name}: created (${counts.total} invites, ${counts.girls}g/${counts.guys}b)`,
    );
  }

  const bootstrap = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  if (bootstrap) {
    await db
      .insert(allowedEmails)
      .values({ email: bootstrap, role: "ADMIN" })
      .onConflictDoNothing();
    console.log(`allowlist: ${bootstrap} (ADMIN)`);
  } else {
    console.log(
      "allowlist: BOOTSTRAP_ADMIN_EMAIL not set — the first allowed sign-in will still become ADMIN once you set it",
    );
  }
}

function nextDay(date: string) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

main()
  .then(() => {
    console.log("seed complete");
    process.exit(0);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

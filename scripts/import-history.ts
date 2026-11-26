/**
 * Imports the four historical guest lists from `context/guestlists/`.
 *
 * A script rather than four passes through the import UI, because two of these
 * events need a data-quality note attached at the same moment their figures land,
 * and because a one-off write to production should be reviewable and repeatable
 * rather than a sequence of clicks nobody can check afterwards.
 *
 * Idempotent throughout: guests upsert on (event, source, sourceId) and metrics
 * upsert on the event, so running it twice changes nothing.
 *
 *   npm run db:import-history -- --env=preview
 *   npm run db:import-history -- --env=production --yes
 */
import "./env";

import { HISTORY_FLAGS } from "./history-notes";

import { readFileSync } from "node:fs";

import { neon } from "@neondatabase/serverless";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import * as schema from "@/lib/db/schema";
import {
  eventMetrics,
  eventPricingRules,
  events,
  terms,
} from "@/lib/db/schema";
import { importGuests } from "@/lib/guests";
import { parseGuestCsv } from "@/lib/ingest/csv-adapter";
import { computeMetrics } from "@/lib/ingest/metrics";

const ENVIRONMENTS = {
  production: "DATABASE_URL_PRODUCTION",
  preview: "DATABASE_URL_PREVIEW",
} as const;

type EnvName = keyof typeof ENVIRONMENTS;



const HISTORY = [
  { event: "Halloween Night", file: "halloween", termLabel: "2025-26" },
  { event: "Masquerade", file: "masquerade", termLabel: "2025-26" },
  { event: "Decades Night", file: "decades", termLabel: "2025-26" },
  { event: "Toga Party", file: "toga", termLabel: "2025-26" },
] as const;

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function parseTarget(): EnvName {
  const value = process.argv
    .find((arg) => arg.startsWith("--env="))
    ?.split("=")[1];

  if (!value) {
    fail(
      [
        "No target given. This writes guest rows; it never runs against a default.",
        "",
        "  npm run db:import-history -- --env=preview",
        "  npm run db:import-history -- --env=production --yes",
      ].join("\n"),
    );
  }
  if (!(value in ENVIRONMENTS)) {
    fail(`Unknown target "${value}". Expected: production, preview.`);
  }
  return value as EnvName;
}

function describe(url: string) {
  return connectionHost(url);
}

async function main() {
  const target = parseTarget();
  const url = process.env[ENVIRONMENTS[target]];
  if (!url) fail(`${ENVIRONMENTS[target]} is not set. See .env.example.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target]);
  if (problem) fail(problem);

  console.log(`\ntarget:  ${target}`);
  console.log(`host:    ${describe(url)}`);

  if (target === "production" && !process.argv.includes("--yes")) {
    fail(
      [
        "Refusing to write to production without --yes.",
        "",
        "Check the host above, then:",
        "  npm run db:import-history -- --env=production --yes",
      ].join("\n"),
    );
  }

  const db = drizzle(neon(url), { schema });
  const roster = await db.query.brothers.findMany({
    columns: { id: true, name: true },
  });
  console.log(`roster:  ${roster.length} brothers for inviter matching\n`);

  for (const entry of HISTORY) {
    const term = await db.query.terms.findFirst({
      where: eq(terms.label, entry.termLabel),
    });
    if (!term) {
      console.log(`skip  ${entry.event} — no term ${entry.termLabel}`);
      continue;
    }

    const event = await db.query.events.findFirst({
      where: and(eq(events.termId, term.id), eq(events.name, entry.event)),
    });
    if (!event) {
      console.log(`skip  ${entry.event} — no such event in ${entry.termLabel}`);
      continue;
    }

    /*
     * Historical events were seeded without a pricing snapshot, so the price
     * mismatch flag — the biggest pile in triage — could never fire on any of
     * them. Backfilling is accurate rather than assumed: the form's own totals
     * check out against $15 a guy and $5 a girl (7 guys and 15 girls billed
     * $180), which is the tariff still in the templates.
     */
    const existingRules = await db.query.eventPricingRules.findMany({
      where: eq(eventPricingRules.eventId, event.id),
    });
    if (existingRules.length === 0) {
      const templates = await db.query.pricingRuleTemplates.findMany();
      if (templates.length > 0) {
        await db.insert(eventPricingRules).values(
          templates.map((rule, index) => ({
            eventId: event.id,
            label: rule.label,
            unitPrice: rule.unitPrice,
            appliesToField: rule.appliesToField,
            sortOrder: index,
          })),
        );
      }
    }

    const text = readFileSync(`context/guestlists/${entry.file}.csv`, "utf8");
    const parsed = parseGuestCsv(`${entry.file}.csv`, text);
    const metrics = computeMetrics(parsed.guests);

    /*
     * The app's write path, not a copy of it.
     *
     * This block duplicated `importGuests` field for field and differed in one
     * word: guests used onConflictDoNothing while the metrics upsert below uses
     * onConflictDoUpdate. So re-running after correcting a CSV — which is what
     * this script is documented to be for — updated the metrics from the new
     * file and left the guest rows on the old one, then printed the parsed
     * count as "ok N rows" either way. The two then disagreed, and every
     * figure downstream computed from the stale half.
     */
    const written = await importGuests(event.id, "CSV", parsed.guests, db);
    const matched = written.matchedInviters;

    const metricValues = {
      totalInvites: metrics.totalInvites,
      approvedGuests: metrics.approvedGuests,
      approvedRevenue: String(metrics.approvedRevenue),
      submittedRevenue: String(metrics.submittedRevenue),
      girls: metrics.girls,
      guys: metrics.guys,
      computedFrom: "CSV" as const,
      computedAt: new Date(),
      dataQualityNote: HISTORY_FLAGS[entry.event]?.note ?? null,
      dataQualityAffects: HISTORY_FLAGS[entry.event]?.affects ?? null,
    };

    await db
      .insert(eventMetrics)
      .values({ eventId: event.id, ...metricValues })
      .onConflictDoUpdate({
        target: eventMetrics.eventId,
        set: metricValues,
      });

    console.log(
      `ok    ${entry.event.padEnd(14)} ${String(parsed.guests.length).padStart(3)} rows · ` +
        `${metrics.totalInvites} invites · ${metrics.approvedGuests} approved · ` +
        `$${metrics.approvedRevenue} · ${matched} inviters matched` +
        (HISTORY_FLAGS[entry.event] ? "  [FLAGGED]" : ""),
    );
  }

  console.log(
    `\ndone. Flagged events show the note inline on approval-derived figures.\n`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
